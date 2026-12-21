"""Rutas de tarifas (RF-02, D-026): consulta y administración."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.cobros import TarifaEntrada, TarifaSalida
from app.services.cobros import tarifas as servicio

router = APIRouter(prefix="/api/v1", tags=["Cobros"])


@router.get("/tarifas", response_model=list[TarifaSalida])
def listar_tarifas(
    sesion: SesionActual = Depends(require_permiso("administrar_tarifas")),
    db: Session = Depends(get_db),
) -> list[TarifaSalida]:
    """Tarifas de la junta activa, la vigente primero."""
    assert sesion.junta_id is not None
    return servicio.listar_tarifas(db, sesion.junta_id)


@router.post("/tarifas", status_code=status.HTTP_201_CREATED, response_model=TarifaSalida)
def crear_tarifa(
    datos: TarifaEntrada,
    sesion: SesionActual = Depends(require_permiso("administrar_tarifas")),
    db: Session = Depends(get_db),
) -> TarifaSalida:
    """Crea la nueva tarifa vigente; las anteriores quedan desactivadas."""
    assert sesion.junta_id is not None
    return servicio.crear_tarifa(db, sesion.junta_id, sesion.id_usuario, datos)
