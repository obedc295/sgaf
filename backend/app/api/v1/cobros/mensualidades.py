"""Rutas de generación de mensualidades (CU-03 2a)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.cobros import GeneracionPreviewSalida, GeneracionSalida, PeriodoEntrada
from app.services.cobros import mensualidades as servicio

router = APIRouter(prefix="/api/v1", tags=["Cobros"])

PERMISO = "registrar_cobros"


@router.post("/mensualidades/generar/preview", response_model=GeneracionPreviewSalida)
def previsualizar_generacion(
    datos: PeriodoEntrada,
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> GeneracionPreviewSalida:
    """Cuántas mensualidades se crearían y por cuánto, sin escribir nada."""
    assert sesion.junta_id is not None
    return servicio.preview_generar(db, sesion.junta_id, datos.anio, datos.mes, datos.dia)


@router.post(
    "/mensualidades/generar",
    status_code=status.HTTP_201_CREATED,
    response_model=GeneracionSalida,
)
def generar_mensualidades(
    datos: PeriodoEntrada,
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> GeneracionSalida:
    """Crea las mensualidades pendientes del período (montos congelados)."""
    assert sesion.junta_id is not None
    return servicio.generar(
        db, sesion.junta_id, sesion.id_usuario, datos.anio, datos.mes, datos.dia
    )
