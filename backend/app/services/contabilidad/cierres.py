"""Control mensual y cierre de mes (CU-05 2d–2e, RF-11, RF-12).

Principios:
- los totales se calculan desde los movimientos registrados; el único
  monto guardado es el `saldo_inicial` (digitado por la junta SOLO en el
  primer período histórico, o heredado automáticamente del cierre anterior)
  y el `saldo_final` congelado al cerrar (D-053);
- cerrar un mes exige que el mes ya haya finalizado, que todos los meses
  anteriores desde el arranque de la junta estén cerrados (D-054), guarda
  notas aclaratorias, bloquea el período vía R5 y traslada el saldo final
  al mes siguiente;
- la reapertura de un mes cerrado es excepcional (permiso
  `gestionar_cierres`), exige motivo >= 20 caracteres, sigue regla
  LIFO estricta (el mes siguiente debe estar abierto y sin operaciones) y
  queda auditada como `REABRIR_PERIODO_CONTABLE`.
"""

from __future__ import annotations

import calendar
from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import (
    CierreMensual,
    ComprobanteEgreso,
    Concepto,
    Egreso,
    Ingreso,
    Junta,
    Recibo,
)
from app.schemas.egresos import (
    CierreEntrada,
    CierreSalida,
    ControlMensualSalida,
    EstadoMes,
    EstadosMesesSalida,
    MovimientoControl,
    MovimientosPeriodo,
    ReaperturaEntrada,
    ReaperturaSalida,
    SaldoInicialEntrada,
)
from app.services.cobros import comunes, mora

ABIERTO = "ABIERTO"
CERRADO = "CERRADO"


def _cierre_de(db: Session, junta_id: int, anio: int, mes: int) -> CierreMensual | None:
    return db.scalar(
        select(CierreMensual).where(
            CierreMensual.junta_id == junta_id,
            CierreMensual.anio == anio,
            CierreMensual.mes == mes,
        )
    )


def _rango(anio: int, mes: int) -> None:
    if not 1900 <= anio <= 2200:
        raise HTTPException(status_code=400, detail="Año fuera de rango.")
    if not 1 <= mes <= 12:
        raise HTTPException(status_code=400, detail="Mes debe estar entre 1 y 12.")


def _mes_siguiente(anio: int, mes: int) -> tuple[int, int]:
    return (anio + 1, 1) if mes == 12 else (anio, mes + 1)


def _mes_anterior(anio: int, mes: int) -> tuple[int, int]:
    return (anio - 1, 12) if mes == 1 else (anio, mes - 1)


def _periodo(anio: int, mes: int) -> str:
    return comunes.periodo_anio_mes(anio, mes)


def _fecha_actual() -> date:
    """Fecha actual del servidor para evaluar si un mes ya finalizó."""
    return date.today()


def _mes_finalizado(anio: int, mes: int, hoy: date | None = None) -> bool:
    """True si la fecha actual es estrictamente posterior al último día del mes."""
    referencia = hoy if hoy is not None else _fecha_actual()
    ultimo_dia = date(anio, mes, calendar.monthrange(anio, mes)[1])
    return referencia > ultimo_dia


def _inicio_contable(db: Session, junta_id: int) -> tuple[int, int] | None:
    """Mes de inicio contable explícito de la junta (`juntas.contabilidad_inicio_*`)."""
    junta = db.get(Junta, junta_id)
    if (
        junta is None
        or junta.contabilidad_inicio_anio is None
        or junta.contabilidad_inicio_mes is None
    ):
        return None
    return (junta.contabilidad_inicio_anio, junta.contabilidad_inicio_mes)


def _existe_algun_cierre(db: Session, junta_id: int) -> bool:
    """True si la junta ya tiene al menos un período CERRADO."""
    cantidad = db.scalar(
        select(func.count())
        .select_from(CierreMensual)
        .where(CierreMensual.junta_id == junta_id, CierreMensual.cerrado_en.is_not(None))
    )
    return bool(cantidad and int(cantidad) > 0)


def _tiene_operaciones_periodo(db: Session, junta_id: int, anio: int, mes: int) -> bool:
    """True si existen ingresos o egresos vigentes (no anulados) en ese período."""
    inicio = date(anio, mes, 1)
    fin = date(anio, mes, calendar.monthrange(anio, mes)[1])
    hay_ingreso = db.scalar(
        select(func.count())
        .select_from(Ingreso)
        .where(
            Ingreso.junta_id == junta_id,
            Ingreso.fecha >= inicio,
            Ingreso.fecha <= fin,
            Ingreso.anulado_en.is_(None),
        )
    )
    if hay_ingreso and int(hay_ingreso) > 0:
        return True
    hay_egreso = db.scalar(
        select(func.count())
        .select_from(Egreso)
        .where(
            Egreso.junta_id == junta_id,
            Egreso.fecha >= inicio,
            Egreso.fecha <= fin,
            Egreso.anulado_en.is_(None),
        )
    )
    return bool(hay_egreso and int(hay_egreso) > 0)


def _totales_periodo(
    db: Session, junta_id: int, modelo: type[Ingreso] | type[Egreso], inicio: date, fin: date
) -> MovimientosPeriodo:
    """Totales del período separando vigentes y anulados (CU-05 2d)."""
    base = (modelo.junta_id == junta_id) & (modelo.fecha >= inicio) & (modelo.fecha <= fin)
    vigentes = db.execute(
        select(func.count(), func.coalesce(func.sum(modelo.monto), 0)).where(
            base, modelo.anulado_en.is_(None)
        )
    ).one()
    anulados = db.execute(
        select(func.count(), func.coalesce(func.sum(modelo.monto), 0)).where(
            base, modelo.anulado_en.is_not(None)
        )
    ).one()
    return MovimientosPeriodo(
        vigentes_cantidad=int(vigentes[0] or 0),
        vigentes_monto=Decimal(vigentes[1] or 0),
        anulados_cantidad=int(anulados[0] or 0),
        anulados_monto=Decimal(anulados[1] or 0),
    )


def movimientos_periodo(
    db: Session, junta_id: int, inicio: date, fin: date
) -> list[MovimientoControl]:
    """Filas del Control de Ingresos y Egresos: número, descripción y monto (RF-11).

    Ingresos y egresos del período ordenados por fecha; `numero` es la
    posición dentro del período (el formato que usa la junta en su libro).
    """
    ingresos = db.execute(
        select(Ingreso, Concepto.nombre, Recibo.numero)
        .join(Concepto, Concepto.id_concepto == Ingreso.id_concepto)
        .outerjoin(
            Recibo,
            and_(Recibo.id_ingreso == Ingreso.id_ingreso, Recibo.junta_id == junta_id),
        )
        .where(
            Ingreso.junta_id == junta_id,
            Ingreso.fecha >= inicio,
            Ingreso.fecha <= fin,
        )
        .order_by(Ingreso.fecha, Ingreso.id_ingreso)
    ).all()
    egresos = db.execute(
        select(Egreso, ComprobanteEgreso.numero_documento, ComprobanteEgreso.proveedor)
        .join(
            ComprobanteEgreso,
            (ComprobanteEgreso.id_comprobante == Egreso.id_comprobante)
            & (ComprobanteEgreso.junta_id == Egreso.junta_id),
        )
        .where(
            Egreso.junta_id == junta_id,
            Egreso.fecha >= inicio,
            Egreso.fecha <= fin,
        )
        .order_by(Egreso.fecha, Egreso.id_egreso)
    ).all()

    filas: list[MovimientoControl] = []
    for ingreso, concepto, recibo_numero in ingresos:
        referencia = f"Recibo No. {recibo_numero:06d}" if recibo_numero is not None else None
        filas.append(
            MovimientoControl(
                numero=0,
                fecha=ingreso.fecha,
                tipo="INGRESO",
                descripcion=concepto,
                monto=Decimal(ingreso.monto),
                anulado=ingreso.anulado_en is not None,
                referencia=referencia,
                motivo_anulacion=ingreso.motivo_anulacion,
            )
        )
    for egreso, numero_documento, proveedor in egresos:
        if numero_documento:
            referencia = f"Comprobante {numero_documento}"
        elif proveedor:
            referencia = f"Comprobante {proveedor}"
        else:
            referencia = f"Comprobante #{egreso.id_comprobante}"
        filas.append(
            MovimientoControl(
                numero=0,
                fecha=egreso.fecha,
                tipo="EGRESO",
                descripcion=egreso.descripcion,
                monto=Decimal(egreso.monto),
                anulado=egreso.anulado_en is not None,
                referencia=referencia,
                motivo_anulacion=egreso.motivo_anulacion,
            )
        )

    # Orden estable por fecha: a igual fecha van primero los ingresos y,
    # dentro de cada tipo, en el orden en que se registraron.
    filas.sort(key=lambda m: m.fecha)
    for indice, movimiento in enumerate(filas, start=1):
        movimiento.numero = indice
    return filas


def control_mensual(
    db: Session, junta_id: int, anio: int, mes: int, *, con_movimientos: bool = False
) -> ControlMensualSalida:
    """CU-05 2d: saldo inicial, movimientos y saldo final del período.

    `con_movimientos=True` agrega las filas del Control (RF-11); el tablero
    y el Informe Financiero solo necesitan los totales, así que lo omiten.
    """
    _rango(anio, mes)
    inicio = date(anio, mes, 1)
    fin = date(anio, mes, calendar.monthrange(anio, mes)[1])

    cierre = _cierre_de(db, junta_id, anio, mes)
    previo_anio, previo_mes = _mes_anterior(anio, mes)
    previo = _cierre_de(db, junta_id, previo_anio, previo_mes)
    previo_cerrado = previo is not None and previo.cerrado_en is not None

    inicio_contable = _inicio_contable(db, junta_id)
    es_previo_inicio = inicio_contable is not None and (anio, mes) < inicio_contable
    es_primer_periodo = inicio_contable is None or inicio_contable == (anio, mes)
    tiene_algun_cierre = _existe_algun_cierre(db, junta_id)

    # Saldo inicial: si el mes anterior está cerrado, se hereda automáticamente
    # de su saldo_final (salvo que este período ya esté cerrado y congelado).
    estado = CERRADO if cierre is not None and cierre.cerrado_en is not None else ABIERTO
    if estado == CERRADO and cierre is not None:
        saldo_inicial: Decimal | None = cierre.saldo_inicial
    elif es_previo_inicio:
        saldo_inicial = None
    elif previo_cerrado and previo is not None and previo.saldo_final is not None:
        saldo_inicial = previo.saldo_final
    elif cierre is not None:
        saldo_inicial = cierre.saldo_inicial
    else:
        saldo_inicial = None

    ingresos = _totales_periodo(db, junta_id, Ingreso, inicio, fin)
    egresos = _totales_periodo(db, junta_id, Egreso, inicio, fin)

    if estado == CERRADO and cierre is not None and cierre.saldo_final is not None:
        saldo_final: Decimal | None = cierre.saldo_final
    elif saldo_inicial is not None:
        saldo_final = saldo_inicial + ingresos.vigentes_monto - egresos.vigentes_monto
    else:
        saldo_final = None

    mes_finalizado = _mes_finalizado(anio, mes)
    puede_editar_saldo_inicial = (
        estado == ABIERTO and not es_previo_inicio and es_primer_periodo and not tiene_algun_cierre
    )
    puede_cambiar_inicio = inicio_contable is not None and not tiene_algun_cierre

    if es_previo_inicio or es_primer_periodo:
        mes_anterior_cerrado = True
        mes_anterior_periodo: str | None = None
    else:
        mes_anterior_cerrado = previo_cerrado and not _meses_previos_abiertos(
            db, junta_id, anio, mes
        )
        mes_anterior_periodo = _periodo(previo_anio, previo_mes)

    motivo_bloqueo_cierre: str | None = None
    if estado == ABIERTO:
        if es_previo_inicio and inicio_contable is not None:
            motivo_bloqueo_cierre = (
                f"{_periodo(anio, mes)} es anterior al inicio contable "
                f"({_periodo(inicio_contable[0], inicio_contable[1])}). No se cierra."
            )
        elif not mes_finalizado:
            motivo_bloqueo_cierre = (
                f"No se puede cerrar {_periodo(anio, mes)}: el mes aún no ha finalizado."
            )
        elif inicio_contable is None:
            motivo_bloqueo_cierre = (
                f"Inicie la contabilidad y registre el saldo inicial de {_periodo(anio, mes)} "
                "antes de cerrar el mes."
            )
        elif not mes_anterior_cerrado:
            motivo_bloqueo_cierre = (
                f"Debe cerrar {mes_anterior_periodo} antes de cerrar {_periodo(anio, mes)}."
            )
        elif saldo_inicial is None:
            motivo_bloqueo_cierre = (
                f"Falta el saldo inicial de {_periodo(anio, mes)}: "
                "regístrelo antes de cerrar el mes."
            )

    puede_reabrir = False
    motivo_bloqueo_reapertura: str | None = None
    if estado == CERRADO:
        sig_anio, sig_mes = _mes_siguiente(anio, mes)
        sig_cierre = _cierre_de(db, junta_id, sig_anio, sig_mes)
        if sig_cierre is not None and sig_cierre.cerrado_en is not None:
            motivo_bloqueo_reapertura = (
                "Solo se puede reabrir el último mes cerrado. "
                f"Reabra primero {_periodo(sig_anio, sig_mes)}."
            )
        elif _tiene_operaciones_periodo(db, junta_id, sig_anio, sig_mes):
            motivo_bloqueo_reapertura = (
                f"No se puede reabrir {_periodo(anio, mes)} porque "
                f"{_periodo(sig_anio, sig_mes)} ya tiene operaciones registradas."
            )
        else:
            puede_reabrir = True

    movimientos = movimientos_periodo(db, junta_id, inicio, fin) if con_movimientos else []

    return ControlMensualSalida(
        anio=anio,
        mes=mes,
        periodo=_periodo(anio, mes),
        estado=estado,
        saldo_inicial=saldo_inicial,
        ingresos=ingresos,
        egresos=egresos,
        saldo_final=saldo_final,
        cerrado_en=cierre.cerrado_en if cierre is not None else None,
        notas_aclaratorias=cierre.notas_aclaratorias if cierre is not None else None,
        abonados=mora.resumen_abonados(db, junta_id),
        movimientos=movimientos,
        contabilidad_inicio_anio=inicio_contable[0] if inicio_contable else None,
        contabilidad_inicio_mes=inicio_contable[1] if inicio_contable else None,
        es_previo_inicio=es_previo_inicio,
        es_primer_periodo=es_primer_periodo,
        puede_editar_saldo_inicial=puede_editar_saldo_inicial,
        puede_cambiar_inicio=puede_cambiar_inicio,
        mes_finalizado=mes_finalizado,
        mes_anterior_cerrado=mes_anterior_cerrado,
        mes_anterior_periodo=mes_anterior_periodo,
        motivo_bloqueo_cierre=motivo_bloqueo_cierre,
        puede_reabrir=puede_reabrir,
        motivo_bloqueo_reapertura=motivo_bloqueo_reapertura,
    )


def estados_meses(db: Session, junta_id: int, anio: int) -> EstadosMesesSalida:
    """CU-05 paso 1: estado (abierto/cerrado/previo al inicio) de los meses del año."""
    _rango(anio, 1)
    inicio_contable = _inicio_contable(db, junta_id)
    por_mes = {
        c.mes: c
        for c in db.execute(
            select(CierreMensual).where(
                CierreMensual.junta_id == junta_id, CierreMensual.anio == anio
            )
        )
        .scalars()
        .all()
    }
    meses: list[EstadoMes] = []
    for mes in range(1, 13):
        cierre = por_mes.get(mes)
        cerrado = cierre is not None and cierre.cerrado_en is not None
        es_previo = inicio_contable is not None and (anio, mes) < inicio_contable
        meses.append(
            EstadoMes(
                anio=anio,
                mes=mes,
                estado=CERRADO if cerrado else ABIERTO,
                cerrado_en=cierre.cerrado_en if cerrado and cierre is not None else None,
                es_previo_inicio=es_previo,
            )
        )
    return EstadosMesesSalida(
        anio=anio,
        contabilidad_inicio_anio=inicio_contable[0] if inicio_contable else None,
        contabilidad_inicio_mes=inicio_contable[1] if inicio_contable else None,
        puede_cambiar_inicio=inicio_contable is not None and not _existe_algun_cierre(db, junta_id),
        meses=meses,
    )


def establecer_saldo_inicial(
    db: Session, junta_id: int, id_usuario: int, datos: SaldoInicialEntrada
) -> ControlMensualSalida:
    """CU-05 2d: fija el mes de inicio contable (si falta) y su saldo inicial.

    - Si la junta aún no tiene `contabilidad_inicio_*` ni cierres, este mes
      pasa a ser el inicio contable explícito de la junta.
    - Si ya tiene inicio contable fijado, solo se permite editar el saldo en
      ese mismo mes mientras siga ABIERTO y no haya ningún mes CERRADO.
    - Cualquier otro mes (anterior o posterior al inicio) responde 409.
    """
    _rango(datos.anio, datos.mes)
    # R5: un mes cerrado no admite cambios.
    comunes.mes_abierto(db, junta_id, date(datos.anio, datos.mes, 1))

    junta = db.get(Junta, junta_id)
    if junta is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Junta no encontrada.")

    if _existe_algun_cierre(db, junta_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Ya existe un período cerrado en la junta; el inicio contable y el saldo "
                "inicial ya son inmutables."
            ),
        )

    inicio_contable = _inicio_contable(db, junta_id)
    fijando_inicio = False
    if inicio_contable is None:
        junta.contabilidad_inicio_anio = datos.anio
        junta.contabilidad_inicio_mes = datos.mes
        fijando_inicio = True
    elif (datos.anio, datos.mes) != inicio_contable:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "El saldo inicial solo puede registrarse en el mes de inicio contable "
                f"de la junta ({_periodo(inicio_contable[0], inicio_contable[1])})."
            ),
        )

    cierre = _cierre_de(db, junta_id, datos.anio, datos.mes)
    anterior: Decimal | None = None
    if cierre is None:
        cierre = CierreMensual(
            junta_id=junta_id,
            anio=datos.anio,
            mes=datos.mes,
            saldo_inicial=datos.saldo,
        )
        db.add(cierre)
        db.flush()
    else:
        anterior = cierre.saldo_inicial
        cierre.saldo_inicial = datos.saldo

    accion = "ACTUALIZAR_SALDO_INICIAL" if anterior is not None else "SALDO_INICIAL"
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cierres_mensuales",
        id_registro=cierre.id_cierre,
        accion=accion,
        id_usuario=id_usuario,
        datos={
            "periodo": _periodo(datos.anio, datos.mes),
            "anterior": str(anterior) if anterior is not None else None,
            "nuevo": str(datos.saldo),
            "fija_inicio_contable": fijando_inicio,
        },
    )
    db.commit()
    return control_mensual(db, junta_id, datos.anio, datos.mes)


def cambiar_inicio_contable(
    db: Session, junta_id: int, id_usuario: int, datos: SaldoInicialEntrada
) -> ControlMensualSalida:
    """Reubica el mes de inicio contable mientras no exista ningún período cerrado.

    Limpia el `saldo_inicial` del borrador anterior (si era otro mes) y fija
    el nuevo mes de inicio con su saldo inicial. Si ya existe al menos un mes
    cerrado, rechaza el cambio con 409 Conflict.
    """
    _rango(datos.anio, datos.mes)
    comunes.mes_abierto(db, junta_id, date(datos.anio, datos.mes, 1))

    junta = db.get(Junta, junta_id)
    if junta is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Junta no encontrada.")

    if _existe_algun_cierre(db, junta_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Ya existe un período cerrado en la junta; el inicio contable y el saldo "
                "inicial ya son inmutables."
            ),
        )

    inicio_anterior = _inicio_contable(db, junta_id)
    saldo_anterior: Decimal | None = None
    if inicio_anterior is not None and inicio_anterior != (datos.anio, datos.mes):
        cierre_anterior = _cierre_de(db, junta_id, inicio_anterior[0], inicio_anterior[1])
        if cierre_anterior is not None and cierre_anterior.cerrado_en is None:
            saldo_anterior = cierre_anterior.saldo_inicial
            # `saldo_inicial` es NOT NULL en cierres_mensuales; se elimina el borrador no cerrado
            # (sin movimientos financieros) conservando el rastro en auditoría.
            db.delete(cierre_anterior)
            db.flush()

    junta.contabilidad_inicio_anio = datos.anio
    junta.contabilidad_inicio_mes = datos.mes

    cierre = _cierre_de(db, junta_id, datos.anio, datos.mes)
    if cierre is None:
        cierre = CierreMensual(
            junta_id=junta_id,
            anio=datos.anio,
            mes=datos.mes,
            saldo_inicial=datos.saldo,
        )
        db.add(cierre)
        db.flush()
    else:
        if saldo_anterior is None and inicio_anterior == (datos.anio, datos.mes):
            saldo_anterior = cierre.saldo_inicial
        cierre.saldo_inicial = datos.saldo

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cierres_mensuales",
        id_registro=cierre.id_cierre,
        accion="REUBICAR_INICIO_CONTABLE",
        id_usuario=id_usuario,
        datos={
            "inicio_anterior": (
                _periodo(inicio_anterior[0], inicio_anterior[1]) if inicio_anterior else None
            ),
            "saldo_anterior": str(saldo_anterior) if saldo_anterior is not None else None,
            "inicio_nuevo": _periodo(datos.anio, datos.mes),
            "saldo_nuevo": str(datos.saldo),
        },
    )
    db.commit()
    return control_mensual(db, junta_id, datos.anio, datos.mes)


def _meses_previos_abiertos(db: Session, junta_id: int, anio: int, mes: int) -> list[str]:
    """D-054: desde el mes de inicio contable explícito hasta el anterior al cierre."""
    inicio_contable = _inicio_contable(db, junta_id)
    if inicio_contable is None or inicio_contable >= (anio, mes):
        return []

    abiertos: list[str] = []
    cursor = inicio_contable
    while cursor < (anio, mes):
        cierre = _cierre_de(db, junta_id, cursor[0], cursor[1])
        if cierre is None or cierre.cerrado_en is None:
            abiertos.append(_periodo(cursor[0], cursor[1]))
        cursor = _mes_siguiente(*cursor)
    return abiertos


def cerrar_mes(db: Session, junta_id: int, id_usuario: int, datos: CierreEntrada) -> CierreSalida:
    """CU-05 2e: congela el mes finalizado, traslada el saldo y bloquea el período (R5)."""
    _rango(datos.anio, datos.mes)
    inicio_contable = _inicio_contable(db, junta_id)
    if inicio_contable is not None and (datos.anio, datos.mes) < inicio_contable:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"{_periodo(datos.anio, datos.mes)} es anterior al inicio contable "
                f"({_periodo(inicio_contable[0], inicio_contable[1])}) y no se puede cerrar."
            ),
        )

    hoy = _fecha_actual()
    if not _mes_finalizado(datos.anio, datos.mes, hoy):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"No se puede cerrar {_periodo(datos.anio, datos.mes)}: el mes aún no ha "
                f"finalizado (hoy es {hoy.isoformat()})."
            ),
        )

    if inicio_contable is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Inicie la contabilidad y registre el saldo inicial de "
                f"{_periodo(datos.anio, datos.mes)} antes de cerrar el mes."
            ),
        )

    cierre = _cierre_de(db, junta_id, datos.anio, datos.mes)
    if cierre is not None and cierre.cerrado_en is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"El mes de {_periodo(datos.anio, datos.mes)} ya está cerrado.",
        )

    abiertos = _meses_previos_abiertos(db, junta_id, datos.anio, datos.mes)
    if abiertos:
        prev_anio, prev_mes = _mes_anterior(datos.anio, datos.mes)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Debe cerrar {_periodo(prev_anio, prev_mes)} "
                f"antes de cerrar {_periodo(datos.anio, datos.mes)}."
            ),
        )

    es_mes_inicio = (datos.anio, datos.mes) == inicio_contable
    prev_anio, prev_mes = _mes_anterior(datos.anio, datos.mes)
    previo = _cierre_de(db, junta_id, prev_anio, prev_mes)
    if (
        not es_mes_inicio
        and previo is not None
        and previo.cerrado_en is not None
        and previo.saldo_final is not None
    ):
        saldo_inicial_heredado = previo.saldo_final
        if cierre is None:
            cierre = CierreMensual(
                junta_id=junta_id,
                anio=datos.anio,
                mes=datos.mes,
                saldo_inicial=saldo_inicial_heredado,
            )
            db.add(cierre)
            db.flush()
        else:
            cierre.saldo_inicial = saldo_inicial_heredado
    elif cierre is None or cierre.saldo_inicial is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Falta el saldo inicial de {_periodo(datos.anio, datos.mes)}: "
                "regístrelo antes de cerrar el mes."
            ),
        )

    control = control_mensual(db, junta_id, datos.anio, datos.mes)
    saldo_inicial = cierre.saldo_inicial
    saldo_final = (
        saldo_inicial + control.ingresos.vigentes_monto - control.egresos.vigentes_monto
    )
    notas = datos.notas_aclaratorias.strip() if datos.notas_aclaratorias else None

    cierre.saldo_inicial = saldo_inicial
    cierre.saldo_final = saldo_final
    cierre.notas_aclaratorias = notas
    cierre.cerrado_en = datetime.now(UTC)
    cierre.cerrado_por = id_usuario

    # Traslado del saldo final al mes siguiente (si ya existe abierto, se recalcula).
    sig_anio, sig_mes = _mes_siguiente(datos.anio, datos.mes)
    siguiente = _cierre_de(db, junta_id, sig_anio, sig_mes)
    if siguiente is None:
        db.add(
            CierreMensual(
                junta_id=junta_id,
                anio=sig_anio,
                mes=sig_mes,
                saldo_inicial=saldo_final,
            )
        )
    elif siguiente.cerrado_en is None:
        siguiente.saldo_inicial = saldo_final
    db.flush()

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cierres_mensuales",
        id_registro=cierre.id_cierre,
        accion="CERRAR_MES",
        id_usuario=id_usuario,
        datos={
            "periodo": _periodo(datos.anio, datos.mes),
            "saldo_inicial": str(saldo_inicial),
            "total_ingresos": str(control.ingresos.vigentes_monto),
            "total_egresos": str(control.egresos.vigentes_monto),
            "saldo_final": str(saldo_final),
            "notas": notas,
        },
    )
    db.commit()

    return CierreSalida(
        id_cierre=cierre.id_cierre,
        anio=datos.anio,
        mes=datos.mes,
        saldo_inicial=saldo_inicial,
        saldo_final=saldo_final,
        notas_aclaratorias=notas,
        cerrado_en=cierre.cerrado_en,
        trasladado_a=_periodo(sig_anio, sig_mes),
    )


def reabrir_mes(
    db: Session,
    junta_id: int,
    id_usuario: int,
    anio: int,
    mes: int,
    datos: ReaperturaEntrada,
) -> ReaperturaSalida:
    """Reapertura controlada de un período cerrado (regla LIFO estricta).

    Solo procede si el mes siguiente está abierto y no tiene operaciones
    vigentes registradas (las anuladas se ignoran). Registra auditoría obligatoria
    `REABRIR_PERIODO_CONTABLE`.
    """
    _rango(anio, mes)
    inicio_contable = _inicio_contable(db, junta_id)
    if inicio_contable is not None and (anio, mes) < inicio_contable:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"{_periodo(anio, mes)} es anterior al inicio contable "
                f"({_periodo(inicio_contable[0], inicio_contable[1])}) y no se puede reabrir."
            ),
        )
    cierre = _cierre_de(db, junta_id, anio, mes)
    if cierre is None or cierre.cerrado_en is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"El mes de {_periodo(anio, mes)} no está cerrado.",
        )

    sig_anio, sig_mes = _mes_siguiente(anio, mes)
    sig_cierre = _cierre_de(db, junta_id, sig_anio, sig_mes)
    if sig_cierre is not None and sig_cierre.cerrado_en is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Solo se puede reabrir el último mes cerrado. "
                f"Reabra primero {_periodo(sig_anio, sig_mes)}."
            ),
        )

    if _tiene_operaciones_periodo(db, junta_id, sig_anio, sig_mes):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"No se puede reabrir {_periodo(anio, mes)} porque "
                f"{_periodo(sig_anio, sig_mes)} ya tiene operaciones registradas."
            ),
        )

    saldo_final_anterior = cierre.saldo_final
    ahora = datetime.now(UTC)

    # Conserva el rastro histórico en auditoría y vuelve el período a ABIERTO.
    cierre.cerrado_en = None
    cierre.cerrado_por = None
    cierre.saldo_final = None

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cierres_mensuales",
        id_registro=cierre.id_cierre,
        accion="REABRIR_PERIODO_CONTABLE",
        id_usuario=id_usuario,
        datos={
            "usuario_id": id_usuario,
            "junta_id": junta_id,
            "periodo": _periodo(anio, mes),
            "saldo_final_anterior": (
                str(saldo_final_anterior) if saldo_final_anterior is not None else None
            ),
            "motivo": datos.motivo,
            "timestamp": ahora.isoformat(),
        },
    )
    db.commit()

    return ReaperturaSalida(
        id_cierre=cierre.id_cierre,
        anio=anio,
        mes=mes,
        periodo=_periodo(anio, mes),
        estado=ABIERTO,
        saldo_final_anterior=saldo_final_anterior,
        motivo=datos.motivo,
    )
