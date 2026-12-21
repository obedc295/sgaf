"""Conciliación de recibos contra talonarios (CU-05 2f, RF-14).

Compara el total de los recibos vigentes del sistema en un período con el
total de talonarios que informa la junta, y señala números de recibo
ausentes en la serie. Solo agrega una fila en `conciliaciones`: **no**
altera recibos, ingresos ni mensualidades.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Conciliacion, Ingreso, Recibo
from app.schemas.informes import (
    ConciliacionEntrada,
    ConciliacionListadoSalida,
    ConciliacionPreviewSalida,
    ConciliacionSalida,
)

# Propuesta inicial sin conciliación previa: ~3 meses (CU-05 2f).
DIAS_PROPUESTOS = 90


def _ultima(db: Session, junta_id: int) -> Conciliacion | None:
    return db.scalar(
        select(Conciliacion)
        .where(Conciliacion.junta_id == junta_id)
        .order_by(Conciliacion.fecha_hasta.desc(), Conciliacion.id_conciliacion.desc())
        .limit(1)
    )


def _validar_periodo(fecha_desde: date, fecha_hasta: date) -> None:
    if fecha_desde > fecha_hasta:
        raise HTTPException(
            status_code=400,
            detail="El período no es válido: la fecha inicial no puede ser posterior a la final.",
        )
    if fecha_hasta > date.today():
        raise HTTPException(
            status_code=400,
            detail="El período no puede terminar en una fecha futura.",
        )


def _recibos_periodo(
    db: Session, junta_id: int, desde: date, hasta: date
) -> Sequence[tuple[int, Decimal, datetime | None]]:
    """Recibos del período con el monto y estado de su ingreso."""
    return db.execute(
        select(Recibo.numero, Ingreso.monto, Ingreso.anulado_en)
        .join(
            Ingreso,
            and_(Ingreso.id_ingreso == Recibo.id_ingreso, Ingreso.junta_id == Recibo.junta_id),
        )
        .where(
            Recibo.junta_id == junta_id,
            Recibo.fecha_emision >= desde,
            Recibo.fecha_emision <= hasta,
        )
        .order_by(Recibo.numero)
    ).all()


def preview(
    db: Session, junta_id: int, fecha_desde: date | None, fecha_hasta: date | None
) -> ConciliacionPreviewSalida:
    """CU-05 2f: totales del sistema y período propuesto (sin guardar)."""
    ultima = _ultima(db, junta_id)
    hoy = date.today()
    if fecha_hasta is None:
        fecha_hasta = hoy
    if fecha_desde is None:
        if ultima is not None:
            fecha_desde = ultima.fecha_hasta + timedelta(days=1)
        else:
            fecha_desde = fecha_hasta - timedelta(days=DIAS_PROPUESTOS)
        if fecha_desde > fecha_hasta:
            fecha_desde = fecha_hasta
    _validar_periodo(fecha_desde, fecha_hasta)

    filas = _recibos_periodo(db, junta_id, fecha_desde, fecha_hasta)
    vigentes = [(n, m) for n, m, a in filas if a is None]
    anulados = [(n, m) for n, m, a in filas if a is not None]

    numeros = sorted({n for n, _, _ in filas})
    faltantes: list[int] = []
    if numeros:
        presentes = set(numeros)
        faltantes = [n for n in range(numeros[0], numeros[-1] + 1) if n not in presentes]

    return ConciliacionPreviewSalida(
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        total_sistema=sum((m for _, m in vigentes), Decimal("0")),
        vigentes_cantidad=len(vigentes),
        anulados_cantidad=len(anulados),
        anulados_monto=sum((m for _, m in anulados), Decimal("0")),
        numeros_faltantes=faltantes,
        ultima_conciliacion=ultima.fecha_hasta if ultima is not None else None,
    )


def _salida(registro: Conciliacion) -> ConciliacionSalida:
    return ConciliacionSalida(
        id_conciliacion=registro.id_conciliacion,
        fecha_desde=registro.fecha_desde,
        fecha_hasta=registro.fecha_hasta,
        total_sistema=registro.total_sistema,
        total_talonarios=registro.total_talonarios,
        diferencia=registro.total_sistema - registro.total_talonarios,
        observaciones=registro.observaciones,
        creado_en=registro.creado_en,
    )


def crear(
    db: Session, junta_id: int, id_usuario: int, datos: ConciliacionEntrada
) -> ConciliacionSalida:
    """CU-05 2f: guarda la conciliación sin alterar registros (RF-14)."""
    _validar_periodo(datos.fecha_desde, datos.fecha_hasta)
    vista = preview(db, junta_id, datos.fecha_desde, datos.fecha_hasta)
    diferencia = vista.total_sistema - datos.total_talonarios
    observaciones = datos.observaciones.strip() if datos.observaciones else None
    if diferencia != Decimal("0") and (observaciones is None or len(observaciones) < 5):
        raise HTTPException(
            status_code=400,
            detail=(
                "Hay una diferencia entre el sistema y los talonarios: "
                "describa las observaciones (mínimo 5 caracteres) antes de guardar."
            ),
        )

    registro = Conciliacion(
        junta_id=junta_id,
        fecha_desde=datos.fecha_desde,
        fecha_hasta=datos.fecha_hasta,
        total_sistema=vista.total_sistema,
        total_talonarios=datos.total_talonarios,
        observaciones=observaciones,
        creado_por=id_usuario,
    )
    db.add(registro)
    db.flush()
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="conciliaciones",
        id_registro=registro.id_conciliacion,
        accion="CREA_CONCILIACION",
        id_usuario=id_usuario,
        datos={
            "periodo": f"{datos.fecha_desde.isoformat()} a {datos.fecha_hasta.isoformat()}",
            "total_sistema": str(vista.total_sistema),
            "total_talonarios": str(datos.total_talonarios),
            "diferencia": str(diferencia),
        },
    )
    db.commit()
    return _salida(registro)


def listado(db: Session, junta_id: int) -> ConciliacionListadoSalida:
    """Conciliaciones guardadas de la junta, de la más reciente a la antigua."""
    registros = list(
        db.execute(
            select(Conciliacion)
            .where(Conciliacion.junta_id == junta_id)
            .order_by(Conciliacion.fecha_hasta.desc(), Conciliacion.id_conciliacion.desc())
        )
        .scalars()
        .all()
    )
    return ConciliacionListadoSalida(
        items=[_salida(r) for r in registros],
        total=len(registros),
    )
