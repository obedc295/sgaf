"""Cobro de mensualidades, conexión y tareas (CU-03, RF-05…RF-08, RF-17).

Reglas aplicadas aquí: sin pagos parciales, total recalculado por el
servidor (nunca lo que envía el navegador), una sola transacción para el
registro financiero, correlativo reservado con bloqueo de fila y recibo
digital conservado. Si el PDF falla después del commit, el cobro queda
intacto y solo se marca el archivo como pendiente.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Concepto, Ingreso, Mensualidad, Pegue, Recibo, TareaConexion
from app.schemas.cobros import (
    ArchivoReciboSalida,
    CobroConexionSalida,
    CobroEntrada,
    CobroPreviewSalida,
    CobroResultadoSalida,
    IngresoSalida,
    MesAnio,
    PagoConexionEntrada,
    PeriodoMonto,
    ReciboSalida,
    TareaEntrada,
)
from app.schemas.conexiones import ConexionDetalleSalida
from app.services.cobros import comunes, mensualidades, recibos, tarifas
from app.services.padron import comunes as padron
from app.services.padron import conexiones as servicio_conexiones

CONCEPTO_MENSUALIDAD = "Tarifa mensual"
CONEXION_EFECTIVO = "Conexión (pago en efectivo)"


# ----------------------------------------------------------------- consultas


def vista_cobro(db: Session, junta_id: int, id_pegue: int) -> CobroConexionSalida:
    """Datos para la pantalla de cobro: pendientes, saldo y tarifa vigente."""
    pegue = padron.pegue_o_404(db, junta_id, id_pegue)
    pendientes = mensualidades.pendientes(db, junta_id, id_pegue)
    try:
        tarifa_activa = tarifas.tarifa_vigente(db, junta_id)
        tarifa = tarifas.a_salida(tarifa_activa)
    except HTTPException:
        tarifa = None
    titular = padron.titular_vigente(db, junta_id, id_pegue)
    persona = (
        padron.persona_salida(padron.persona_o_404(db, junta_id, titular.id_persona))
        if titular is not None
        else None
    )
    ultimo = mensualidades.ultimo_mes_pagado(db, junta_id, id_pegue)
    return CobroConexionSalida(
        id_pegue=pegue.id_pegue,
        estado=padron.nombre_estado(db, pegue.id_estado_pegue),
        cortada=padron.corte_abierto(db, junta_id, id_pegue) is not None,
        num_personas=pegue.num_personas,
        ubicacion=padron.ubicacion(db, pegue),
        costo_conexion=pegue.costo_conexion,
        saldo_conexion=padron.saldo_conexion(db, junta_id, pegue),
        titular=persona,
        tarifa=tarifa,
        pendientes=[mensualidades.a_salida(m) for m in pendientes],
        total_pendiente=sum((m.monto for m in pendientes), Decimal("0")),
        ultimo_mes_pagado=MesAnio(anio=ultimo[0], mes=ultimo[1]) if ultimo else None,
    )


# -------------------------------------------------------------------- cobro


def _ultimo_periodo(db: Session, junta_id: int, id_pegue: int) -> tuple[int, int] | None:
    """Último año/mes con mensualidad de la conexión (para adelantados)."""
    valor = db.scalar(
        select(func.max(Mensualidad.anio * 100 + Mensualidad.mes)).where(
            Mensualidad.junta_id == junta_id, Mensualidad.id_pegue == id_pegue
        )
    )
    if valor is None:
        return None
    return valor // 100, valor % 100


def _calcular_cobro(
    db: Session, junta_id: int, datos: CobroEntrada, *, bloquear: bool
) -> tuple[Pegue, list[Mensualidad], list[PeriodoMonto], Decimal, str]:
    """Valida y calcula el cobro sin escribir nada.

    Con `bloquear=True` bloquea las mensualidades seleccionadas (FOR UPDATE)
    para que dos cobros simultáneos no cubran el mismo mes.
    """
    pegue = padron.pegue_o_404(db, junta_id, datos.id_pegue)
    comunes.mes_abierto(db, junta_id, datos.fecha)
    pagador = datos.nombre_pagador.strip()
    if not pagador:
        raise HTTPException(status_code=400, detail="Indique quién paga.")

    ids = list(dict.fromkeys(datos.mensualidades))
    if not ids and datos.adelantados == 0:
        raise HTTPException(
            status_code=400,
            detail="Marque al menos un mes completo o indique meses por adelantado.",
        )

    if ids:
        consulta = (
            select(Mensualidad)
            .where(Mensualidad.junta_id == junta_id, Mensualidad.id_mensualidad.in_(ids))
            .order_by(Mensualidad.id_mensualidad)
        )
        if bloquear:
            consulta = consulta.with_for_update()
        filas = list(db.execute(consulta).scalars().all())
        if len(filas) != len(ids):
            raise HTTPException(
                status_code=400, detail="Algunas mensualidades seleccionadas no existen."
            )
        for m in filas:
            if m.id_pegue != pegue.id_pegue:
                raise HTTPException(
                    status_code=400,
                    detail="Las mensualidades seleccionadas no pertenecen a esta conexión.",
                )
            if m.id_ingreso is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Uno o más meses ya están pagados. Actualice la lista.",
                )
    else:
        filas = []

    plan: list[PeriodoMonto] = []
    if datos.adelantados > 0:
        # Los adelantados se cobran por encima de los meses vencidos: si queda
        # algún pendiente fuera de la selección, el usuario pagaría dos veces
        # el mismo cargo en el mismo recibo.
        pendientes_ids = {
            m.id_mensualidad for m in mensualidades.pendientes(db, junta_id, pegue.id_pegue)
        }
        sin_incluir = pendientes_ids - set(ids)
        if sin_incluir:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Para cobrar meses por adelantado debe incluir también todas las "
                    f"mensualidades pendientes: faltan {len(sin_incluir)} sin marcar."
                ),
            )
        tarifa = tarifas.tarifa_vigente(db, junta_id)
        base = (
            max((m.anio, m.mes) for m in filas)
            if filas
            else (
                _ultimo_periodo(db, junta_id, pegue.id_pegue)
                or (datos.fecha.year, datos.fecha.month)
            )
        )
        plan = mensualidades.plan_adelantados(
            db,
            junta_id,
            pegue.id_pegue,
            desde=base,
            cantidad=datos.adelantados,
            tarifa=tarifa,
            num_personas=pegue.num_personas,
        )

    total = sum((m.monto for m in filas), Decimal("0")) + sum((p.monto for p in plan), Decimal("0"))
    if total <= 0:
        raise HTTPException(
            status_code=400,
            detail="El total calculado es cero; revise la tarifa antes de cobrar.",
        )
    return pegue, filas, plan, total, pagador


def preview_cobro(db: Session, junta_id: int, datos: CobroEntrada) -> CobroPreviewSalida:
    """Total exacto que cobrará el servidor (sin escribir)."""
    _, filas, plan, total, _ = _calcular_cobro(db, junta_id, datos, bloquear=False)
    return CobroPreviewSalida(
        mensualidades=[mensualidades.a_periodo(m) for m in filas],
        adelantados=plan,
        total=total,
    )


def _ingreso_salida(db: Session, ingreso: Ingreso) -> IngresoSalida:
    concepto = db.get(Concepto, ingreso.id_concepto)
    return IngresoSalida(
        id_ingreso=ingreso.id_ingreso,
        fecha=ingreso.fecha,
        monto=ingreso.monto,
        concepto=concepto.nombre if concepto else "—",
        nombre_pagador=ingreso.nombre_pagador,
        id_pegue=ingreso.id_pegue,
        anulado=ingreso.anulado_en is not None,
    )


def _registrar_ingreso_con_recibo(
    db: Session,
    *,
    junta_id: int,
    id_usuario: int,
    id_pegue: int | None,
    concepto: Concepto,
    monto: Decimal,
    pagador: str,
    fecha: date,
) -> tuple[Ingreso, Recibo]:
    """Ingreso + recibo numerado dentro de la transacción abierta."""
    ingreso = Ingreso(
        junta_id=junta_id,
        id_concepto=concepto.id_concepto,
        id_pegue=id_pegue,
        nombre_pagador=pagador,
        monto=monto,
        fecha=fecha,
        creado_por=id_usuario,
    )
    db.add(ingreso)
    db.flush()
    numero = comunes.reservar_correlativo(db, junta_id, "RECIBO")
    recibo = Recibo(
        junta_id=junta_id,
        id_ingreso=ingreso.id_ingreso,
        numero=numero,
        fecha_emision=fecha,
        codigo_verificacion=recibos.nuevo_codigo_verificacion(),
        creado_por=id_usuario,
    )
    db.add(recibo)
    db.flush()
    return ingreso, recibo


def cobrar(
    db: Session, junta_id: int, id_usuario: int, datos: CobroEntrada
) -> CobroResultadoSalida:
    """CU-03 flujo 4–8: cobra meses completos y emite el recibo (S1)."""
    pegue, filas, plan, total, pagador = _calcular_cobro(db, junta_id, datos, bloquear=True)
    concepto = comunes.concepto_por_nombre(db, CONCEPTO_MENSUALIDAD)

    try:
        ingreso, recibo = _registrar_ingreso_con_recibo(
            db,
            junta_id=junta_id,
            id_usuario=id_usuario,
            id_pegue=pegue.id_pegue,
            concepto=concepto,
            monto=total,
            pagador=pagador,
            fecha=datos.fecha,
        )
        for m in filas:
            m.id_ingreso = ingreso.id_ingreso
        for periodo in plan:
            db.add(
                Mensualidad(
                    junta_id=junta_id,
                    id_pegue=pegue.id_pegue,
                    anio=periodo.anio,
                    mes=periodo.mes,
                    monto=periodo.monto,
                    id_ingreso=ingreso.id_ingreso,
                )
            )
        registrar_auditoria(
            db,
            junta_id=junta_id,
            tabla="ingresos",
            id_registro=ingreso.id_ingreso,
            accion="COBRO_MENSUALIDADES",
            id_usuario=id_usuario,
            datos={
                "id_recibo": recibo.id_recibo,
                "numero": recibo.numero,
                "total": str(total),
                "meses": len(filas) + len(plan),
            },
        )
        db.commit()
    except IntegrityError:
        # Mes ya cubierto por un cobro concurrente (única por período).
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Otro cobro de estos meses está en curso. Intente de nuevo.",
        ) from None

    # El registro financiero ya está confirmado: el PDF es recuperable.
    archivo_ok = recibos.generar_archivo(db, recibo)
    return CobroResultadoSalida(
        ingreso=_ingreso_salida(db, ingreso),
        recibo=recibos.a_salida(db, recibo),
        archivo_disponible=archivo_ok,
    )


def cobrar_conexion(
    db: Session, junta_id: int, id_usuario: int, datos: PagoConexionEntrada
) -> CobroResultadoSalida:
    """CU-03 2b: cobro en efectivo de conexión o reconexión con recibo."""
    pegue = padron.pegue_o_404(db, junta_id, datos.id_pegue)
    comunes.mes_abierto(db, junta_id, datos.fecha)
    pagador = datos.nombre_pagador.strip()
    if not pagador:
        raise HTTPException(status_code=400, detail="Indique quién paga.")

    concepto = db.get(Concepto, datos.id_concepto)
    if concepto is None or not concepto.es_ingreso or not concepto.activo:
        raise HTTPException(status_code=400, detail="Concepto de ingreso inválido.")
    if concepto.nombre == CONEXION_EFECTIVO:
        saldo = padron.saldo_conexion(db, junta_id, pegue)
        if datos.monto > saldo:
            raise HTTPException(
                status_code=400,
                detail=f"El monto no puede superar el saldo pendiente de conexión (L {saldo}).",
            )

    try:
        ingreso, recibo = _registrar_ingreso_con_recibo(
            db,
            junta_id=junta_id,
            id_usuario=id_usuario,
            id_pegue=pegue.id_pegue,
            concepto=concepto,
            monto=datos.monto,
            pagador=pagador,
            fecha=datos.fecha,
        )
        registrar_auditoria(
            db,
            junta_id=junta_id,
            tabla="ingresos",
            id_registro=ingreso.id_ingreso,
            accion="COBRO_CONEXION",
            id_usuario=id_usuario,
            datos={
                "id_recibo": recibo.id_recibo,
                "numero": recibo.numero,
                "total": str(datos.monto),
            },
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se pudo reservar el número de recibo. Intente de nuevo.",
        ) from None

    archivo_ok = recibos.generar_archivo(db, recibo)
    return CobroResultadoSalida(
        ingreso=_ingreso_salida(db, ingreso),
        recibo=recibos.a_salida(db, recibo),
        archivo_disponible=archivo_ok,
    )


def registrar_tarea(
    db: Session, junta_id: int, id_usuario: int, id_pegue: int, datos: TareaEntrada
) -> ConexionDetalleSalida:
    """CU-03 2c: pago en especie del costo de conexión (sin recibo ni efectivo)."""
    pegue = padron.pegue_o_404(db, junta_id, id_pegue)
    comunes.mes_abierto(db, junta_id, datos.fecha)
    saldo = padron.saldo_conexion(db, junta_id, pegue)
    if datos.valor_equivalente > saldo:
        raise HTTPException(
            status_code=400,
            detail=f"El valor no puede superar el saldo pendiente de conexión (L {saldo}).",
        )
    db.add(
        TareaConexion(
            junta_id=junta_id,
            id_pegue=pegue.id_pegue,
            descripcion=datos.descripcion.strip(),
            valor_equivalente=datos.valor_equivalente,
            fecha=datos.fecha,
            creado_por=id_usuario,
        )
    )
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="tareas_conexion",
        id_registro=pegue.id_pegue,
        accion="TAREA_CONEXION",
        id_usuario=id_usuario,
        datos={"valor": str(datos.valor_equivalente), "fecha": datos.fecha.isoformat()},
    )
    db.commit()
    return servicio_conexiones.detalle_conexion(db, junta_id, pegue)


# ------------------------------------------------------------------ recibos


def ver_recibo(db: Session, junta_id: int, id_recibo: int) -> ReciboSalida:
    return recibos.ver_recibo(db, junta_id, id_recibo)


def reintentar_archivo(db: Session, junta_id: int, id_recibo: int) -> ArchivoReciboSalida:
    return recibos.regenerar_archivo(db, junta_id, id_recibo)
