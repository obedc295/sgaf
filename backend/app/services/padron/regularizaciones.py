"""Regularizaciones históricas sin movimiento de caja (aislamiento multijunta).

No crea registros en `ingresos` ni en `recibos` y no altera
`fecha_instalacion`; únicamente deja constancia auditable de que los meses
del rango fueron pagados en una administración anterior según recibo físico.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import RegularizacionHistorica
from app.schemas.conexiones import (
    RegularizacionHistoricaEntrada,
    RegularizacionHistoricaSalida,
)
from app.services.padron import comunes as padron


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
    )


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
    """Registra una regularización histórica validando junta, rango y motivo."""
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

    fila = RegularizacionHistorica(
        junta_id=junta_id,
        id_pegue=id_pegue,
        periodo_desde=datos.periodo_desde,
        periodo_hasta=datos.periodo_hasta,
        referencia_documento=referencia,
        fecha_documento=datos.fecha_documento,
        motivo=motivo,
        creado_por=id_usuario,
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
