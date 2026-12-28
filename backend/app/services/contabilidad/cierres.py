"""Control mensual y cierre de mes (CU-05 2d–2e, RF-11, RF-12).

Principios:
- los totales se calculan desde los movimientos registrados; el único
  monto guardado es el `saldo_inicial` (digitado por la junta en el primer
  período o trasladado desde el cierre anterior) y el `saldo_final`
  congelado al cerrar (D-053);
- cerrar un mes exige que todos los meses anteriores con movimientos
  estén cerrados (D-054), guarda notas aclaratorias, bloquea el período
  vía R5 y traslada el saldo final al mes siguiente;
- no hay reapertura: requiere política aprobada (TODO de fase);
  el permiso `reabrir_periodo` queda sin usar hasta entonces.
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
    saldo_inicial: Decimal | None = cierre.saldo_inicial if cierre is not None else None
    ingresos = _totales_periodo(db, junta_id, Ingreso, inicio, fin)
    egresos = _totales_periodo(db, junta_id, Egreso, inicio, fin)

    estado = CERRADO if cierre is not None and cierre.cerrado_en is not None else ABIERTO
    if estado == CERRADO and cierre is not None and cierre.saldo_final is not None:
        saldo_final: Decimal | None = cierre.saldo_final
    elif saldo_inicial is not None:
        saldo_final = saldo_inicial + ingresos.vigentes_monto - egresos.vigentes_monto
    else:
        saldo_final = None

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
    )


def estados_meses(db: Session, junta_id: int, anio: int) -> EstadosMesesSalida:
    """CU-05 paso 1: estado (abierto/cerrado) de los meses del año."""
    _rango(anio, 1)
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
        meses.append(
            EstadoMes(
                anio=anio,
                mes=mes,
                estado=CERRADO if cerrado else ABIERTO,
                cerrado_en=cierre.cerrado_en if cerrado and cierre is not None else None,
            )
        )
    return EstadosMesesSalida(anio=anio, meses=meses)


def establecer_saldo_inicial(
    db: Session, junta_id: int, id_usuario: int, datos: SaldoInicialEntrada
) -> ControlMensualSalida:
    """CU-05 2d: la junta digita el saldo inicial del primer período (D-053).

    Si el saldo fue trasladado desde el cierre anterior no se puede editar:
    ese valor es el cierre congelado del mes previo.
    """
    _rango(datos.anio, datos.mes)
    # R5: un mes cerrado no admite cambios.
    comunes.mes_abierto(db, junta_id, date(datos.anio, datos.mes, 1))

    cierre = _cierre_de(db, junta_id, datos.anio, datos.mes)
    previo_anio, previo_mes = _mes_anterior(datos.anio, datos.mes)
    previo = _cierre_de(db, junta_id, previo_anio, previo_mes)
    if previo is not None and previo.cerrado_en is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"El saldo inicial de {_periodo(datos.anio, datos.mes)} fue trasladado "
                f"del cierre de {_periodo(previo_anio, previo_mes)} y no se puede modificar."
            ),
        )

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

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cierres_mensuales",
        id_registro=cierre.id_cierre,
        accion="SALDO_INICIAL",
        id_usuario=id_usuario,
        datos={
            "periodo": _periodo(datos.anio, datos.mes),
            "anterior": str(anterior),
            "nuevo": str(datos.saldo),
        },
    )
    db.commit()
    return control_mensual(db, junta_id, datos.anio, datos.mes)


def _meses_previos_abiertos(db: Session, junta_id: int, anio: int, mes: int) -> list[str]:
    """D-054: desde el primer mes con movimientos hasta el anterior al cierre."""
    inicio = date(anio, mes, 1)
    primera_ingreso = db.scalar(
        select(func.min(Ingreso.fecha)).where(Ingreso.junta_id == junta_id, Ingreso.fecha < inicio)
    )
    primera_egreso = db.scalar(
        select(func.min(Egreso.fecha)).where(Egreso.junta_id == junta_id, Egreso.fecha < inicio)
    )
    primeras = [f for f in (primera_ingreso, primera_egreso) if f is not None]
    if not primeras:
        return []

    abiertos: list[str] = []
    cursor = (min(primeras).year, min(primeras).month)
    while cursor < (anio, mes):
        cierre = _cierre_de(db, junta_id, cursor[0], cursor[1])
        if cierre is None or cierre.cerrado_en is None:
            abiertos.append(_periodo(cursor[0], cursor[1]))
        cursor = _mes_siguiente(*cursor)
    return abiertos


def cerrar_mes(db: Session, junta_id: int, id_usuario: int, datos: CierreEntrada) -> CierreSalida:
    """CU-05 2e: congela el mes, traslada el saldo y bloquea el período (R5)."""
    _rango(datos.anio, datos.mes)
    hoy = date.today()
    if (datos.anio, datos.mes) > (hoy.year, hoy.month):
        raise HTTPException(
            status_code=400,
            detail=(
                f"No se puede cerrar {_periodo(datos.anio, datos.mes)}: es un mes futuro "
                f"(el mes actual es {_periodo(hoy.year, hoy.month)})."
            ),
        )

    cierre = _cierre_de(db, junta_id, datos.anio, datos.mes)
    if cierre is not None and cierre.cerrado_en is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"El mes de {_periodo(datos.anio, datos.mes)} ya está cerrado.",
        )
    if cierre is None or cierre.saldo_inicial is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Falta el saldo inicial de {_periodo(datos.anio, datos.mes)}: "
                "regístrelo antes de cerrar el mes."
            ),
        )

    abiertos = _meses_previos_abiertos(db, junta_id, datos.anio, datos.mes)
    if abiertos:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "No se puede cerrar el mes: quedan meses anteriores abiertos "
                f"({'; '.join(abiertos)}). Ciérrelos en orden."
            ),
        )

    control = control_mensual(db, junta_id, datos.anio, datos.mes)
    assert control.saldo_inicial is not None
    assert control.saldo_final is not None
    saldo_final = control.saldo_final
    notas = datos.notas_aclaratorias.strip() if datos.notas_aclaratorias else None

    cierre.saldo_final = saldo_final
    cierre.notas_aclaratorias = notas
    cierre.cerrado_en = datetime.now(UTC)
    cierre.cerrado_por = id_usuario

    # Traslado del saldo final al mes siguiente (si aún no existe fila).
    sig_anio, sig_mes = _mes_siguiente(datos.anio, datos.mes)
    if _cierre_de(db, junta_id, sig_anio, sig_mes) is None:
        db.add(
            CierreMensual(
                junta_id=junta_id,
                anio=sig_anio,
                mes=sig_mes,
                saldo_inicial=saldo_final,
            )
        )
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
            "saldo_inicial": str(control.saldo_inicial),
            "saldo_final": str(saldo_final),
            "notas": notas,
        },
    )
    db.commit()

    return CierreSalida(
        id_cierre=cierre.id_cierre,
        anio=datos.anio,
        mes=datos.mes,
        saldo_inicial=control.saldo_inicial,
        saldo_final=saldo_final,
        notas_aclaratorias=notas,
        cerrado_en=cierre.cerrado_en,
        trasladado_a=_periodo(sig_anio, sig_mes),
    )
