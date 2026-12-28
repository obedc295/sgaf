"""Regularizaciones históricas sin movimiento de caja (aislamiento multijunta).

No crea registros en `ingresos` ni en `recibos` y no altera
`fecha_instalacion`; únicamente deja constancia auditable de que los meses
del rango fueron pagados en una administración anterior según recibo físico.
Las anulaciones conservan el historial (sin borrado físico).
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import String, and_, cast, func, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Mensualidad, Persona, RegularizacionHistorica, Titularidad
from app.schemas.conexiones import (
    AnularRegularizacionEntrada,
    RegularizacionesReporteSalida,
    RegularizacionHistoricaEntrada,
    RegularizacionHistoricaSalida,
    RegularizacionReporteFila,
)
from app.services.padron import comunes as padron

ESTADO_ACTIVA = "ACTIVA"
ESTADO_ANULADA = "ANULADA"


def _a_salida(fila: RegularizacionHistorica) -> RegularizacionHistoricaSalida:
    return RegularizacionHistoricaSalida(
        id=fila.id,
        id_pegue=fila.id_pegue,
        periodo_desde=fila.periodo_desde,
        periodo_hasta=fila.periodo_hasta,
        referencia_documento=fila.referencia_documento,
        fecha_documento=fila.fecha_documento,
        motivo=fila.motivo,
        creado_por=fila.creado_por,
        creado_en=fila.creado_en,
        estado=fila.estado,
        anulado_por=fila.anulado_por,
        anulado_en=fila.anulado_en,
        motivo_anulacion=fila.motivo_anulacion,
    )


def _contar_meses(desde: str, hasta: str) -> int:
    y1, m1 = (int(p) for p in desde.split("-"))
    y2, m2 = (int(p) for p in hasta.split("-"))
    return (y2 - y1) * 12 + (m2 - m1) + 1


def listar_regularizaciones(
    db: Session, junta_id: int, id_pegue: int
) -> list[RegularizacionHistoricaSalida]:
    """Lista las regularizaciones históricas de una conexión de la junta."""
    padron.pegue_o_404(db, junta_id, id_pegue)
    filas = (
        db.execute(
            select(RegularizacionHistorica)
            .where(
                RegularizacionHistorica.junta_id == junta_id,
                RegularizacionHistorica.id_pegue == id_pegue,
            )
            .order_by(
                RegularizacionHistorica.periodo_desde.desc(),
                RegularizacionHistorica.id.desc(),
            )
        )
        .scalars()
        .all()
    )
    return [_a_salida(f) for f in filas]


def crear_regularizacion(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_pegue: int,
    datos: RegularizacionHistoricaEntrada,
) -> RegularizacionHistoricaSalida:
    """Registra una regularización histórica validando junta, rango, traslape y motivo."""
    padron.pegue_o_404(db, junta_id, id_pegue)

    if datos.periodo_desde > datos.periodo_hasta:
        raise HTTPException(
            status_code=400,
            detail="El período «Desde» no puede ser mayor que «Hasta».",
        )

    referencia = datos.referencia_documento.strip()
    if not referencia:
        raise HTTPException(
            status_code=400,
            detail="El número de recibo físico anterior es obligatorio.",
        )

    motivo = datos.motivo.strip()
    if len(motivo) < 10:
        raise HTTPException(
            status_code=400,
            detail="El motivo debe tener al menos 10 caracteres.",
        )

    traslape = db.scalar(
        select(RegularizacionHistorica).where(
            RegularizacionHistorica.junta_id == junta_id,
            RegularizacionHistorica.id_pegue == id_pegue,
            RegularizacionHistorica.estado == ESTADO_ACTIVA,
            RegularizacionHistorica.periodo_desde <= datos.periodo_hasta,
            RegularizacionHistorica.periodo_hasta >= datos.periodo_desde,
        )
    )
    if traslape is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"El rango {datos.periodo_desde} a {datos.periodo_hasta} se traslapa con "
                f"la regularización activa {traslape.periodo_desde} a {traslape.periodo_hasta} "
                f"(Recibo: {traslape.referencia_documento})."
            ),
        )

    fila = RegularizacionHistorica(
        junta_id=junta_id,
        id_pegue=id_pegue,
        periodo_desde=datos.periodo_desde,
        periodo_hasta=datos.periodo_hasta,
        referencia_documento=referencia,
        fecha_documento=datos.fecha_documento,
        motivo=motivo,
        creado_por=id_usuario,
        estado=ESTADO_ACTIVA,
    )
    db.add(fila)
    db.flush()

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="regularizaciones_historicas",
        id_registro=fila.id,
        accion="REGULARIZAR_HISTORICO",
        id_usuario=id_usuario,
        datos={
            "id_pegue": id_pegue,
            "periodo_desde": fila.periodo_desde,
            "periodo_hasta": fila.periodo_hasta,
            "referencia_documento": fila.referencia_documento,
            "fecha_documento": fila.fecha_documento.isoformat(),
            "motivo": fila.motivo,
        },
    )
    db.commit()
    db.refresh(fila)
    return _a_salida(fila)


def anular_regularizacion(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_pegue: int,
    id_regularizacion: int,
    datos: AnularRegularizacionEntrada,
) -> RegularizacionHistoricaSalida:
    """Anula una regularización histórica conservando el historial para auditoría."""
    padron.pegue_o_404(db, junta_id, id_pegue)

    motivo = datos.motivo.strip()
    if len(motivo) < 10:
        raise HTTPException(
            status_code=400,
            detail="El motivo de anulación debe tener al menos 10 caracteres.",
        )

    fila = db.scalar(
        select(RegularizacionHistorica).where(
            RegularizacionHistorica.id == id_regularizacion,
            RegularizacionHistorica.junta_id == junta_id,
            RegularizacionHistorica.id_pegue == id_pegue,
        )
    )
    if fila is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Regularización histórica no encontrada.",
        )
    if fila.estado == ESTADO_ANULADA:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La regularización ya fue anulada.",
        )

    fila.estado = ESTADO_ANULADA
    fila.anulado_por = id_usuario
    fila.anulado_en = datetime.now(UTC)
    fila.motivo_anulacion = motivo
    db.flush()

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="regularizaciones_historicas",
        id_registro=fila.id,
        accion="ANULAR_REGULARIZACION_HISTORICA",
        id_usuario=id_usuario,
        datos={
            "id_pegue": id_pegue,
            "periodo_desde": fila.periodo_desde,
            "periodo_hasta": fila.periodo_hasta,
            "referencia_documento": fila.referencia_documento,
            "motivo_anulacion": motivo,
        },
    )
    db.commit()
    db.refresh(fila)
    return _a_salida(fila)


def reporte_regularizaciones(
    db: Session,
    junta_id: int,
    *,
    estado: str | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
) -> RegularizacionesReporteSalida:
    """Reporte consolidado de regularizaciones históricas de la junta (sin caja)."""
    if estado is not None and estado not in (ESTADO_ACTIVA, ESTADO_ANULADA):
        raise HTTPException(
            status_code=400,
            detail="Estado inválido. Use ACTIVA o ANULADA.",
        )

    conds = [RegularizacionHistorica.junta_id == junta_id]
    if estado is not None:
        conds.append(RegularizacionHistorica.estado == estado)
    if fecha_desde is not None:
        conds.append(RegularizacionHistorica.fecha_documento >= fecha_desde)
    if fecha_hasta is not None:
        conds.append(RegularizacionHistorica.fecha_documento <= fecha_hasta)

    filas = db.execute(
        select(RegularizacionHistorica, Persona.nombre_completo)
        .outerjoin(
            Titularidad,
            and_(
                Titularidad.id_pegue == RegularizacionHistorica.id_pegue,
                Titularidad.junta_id == junta_id,
                Titularidad.fecha_fin.is_(None),
            ),
        )
        .outerjoin(
            Persona,
            and_(
                Persona.id_persona == Titularidad.id_persona,
                Persona.junta_id == junta_id,
            ),
        )
        .where(*conds)
        .order_by(
            RegularizacionHistorica.fecha_documento.desc(),
            RegularizacionHistorica.id.desc(),
        )
    ).all()

    periodo_m = func.concat(
        func.lpad(cast(Mensualidad.anio, String), 4, "0"),
        "-",
        func.lpad(cast(Mensualidad.mes, String), 2, "0"),
    )

    items: list[RegularizacionReporteFila] = []
    total_activos = 0
    total_meses_cubiertos = 0
    monto_estimado_total = Decimal("0.00")

    for reg, titular_nombre in filas:
        meses = _contar_meses(reg.periodo_desde, reg.periodo_hasta)
        monto = db.scalar(
            select(func.coalesce(func.sum(Mensualidad.monto), 0)).where(
                Mensualidad.junta_id == junta_id,
                Mensualidad.id_pegue == reg.id_pegue,
                periodo_m >= reg.periodo_desde,
                periodo_m <= reg.periodo_hasta,
            )
        )
        monto_dec = Decimal(monto or 0)
        if reg.estado == ESTADO_ACTIVA:
            total_activos += 1
            total_meses_cubiertos += meses
            monto_estimado_total += monto_dec

        items.append(
            RegularizacionReporteFila(
                id=reg.id,
                id_pegue=reg.id_pegue,
                titular_nombre=titular_nombre,
                periodo_desde=reg.periodo_desde,
                periodo_hasta=reg.periodo_hasta,
                meses_cubiertos=meses,
                monto_estimado=monto_dec,
                referencia_documento=reg.referencia_documento,
                fecha_documento=reg.fecha_documento,
                motivo=reg.motivo,
                estado=reg.estado,
                creado_en=reg.creado_en,
                anulado_en=reg.anulado_en,
                motivo_anulacion=reg.motivo_anulacion,
            )
        )

    return RegularizacionesReporteSalida(
        items=items,
        total_registros=len(items),
        total_activos=total_activos,
        total_meses_cubiertos=total_meses_cubiertos,
        monto_estimado_total=monto_estimado_total,
    )
