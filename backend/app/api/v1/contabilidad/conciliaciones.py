"""Conciliación de recibos contra talonarios (CU-05 2f, RF-14).

Escritura con `gestionar_cierres` (el permiso ya cubre «cierres y
conciliaciones»); lectura también para `ver_informes`. La conciliación
solo agrega su propia fila: no altera recibos ni ingresos.
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso, require_permiso_alguno
from app.schemas.informes import (
    ConciliacionEntrada,
    ConciliacionListadoSalida,
    ConciliacionPreviewSalida,
    ConciliacionSalida,
)
from app.services.informes import conciliacion as servicio

router = APIRouter(prefix="/api/v1", tags=["Contabilidad"])

LECTURA = require_permiso_alguno("gestionar_cierres", "ver_informes")
ESCRITURA = require_permiso("gestionar_cierres")


@router.get("/conciliaciones/preview", response_model=ConciliacionPreviewSalida)
def vista_previa(
    fecha_desde: date | None = Query(default=None),
    fecha_hasta: date | None = Query(default=None),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ConciliacionPreviewSalida:
    """CU-05 2f: totales del sistema y período propuesto (sin guardar)."""
    assert sesion.junta_id is not None
    return servicio.preview(db, sesion.junta_id, fecha_desde, fecha_hasta)


@router.get("/conciliaciones", response_model=ConciliacionListadoSalida)
def listar(
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ConciliacionListadoSalida:
    """Conciliaciones guardadas de la junta activa."""
    assert sesion.junta_id is not None
    return servicio.listado(db, sesion.junta_id)


@router.post(
    "/conciliaciones",
    status_code=status.HTTP_201_CREATED,
    response_model=ConciliacionSalida,
)
def guardar(
    datos: ConciliacionEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ConciliacionSalida:
    """CU-05 2f: guarda la conciliación; exige observaciones si hay diferencia."""
    assert sesion.junta_id is not None
    return servicio.crear(db, sesion.junta_id, sesion.id_usuario, datos)
