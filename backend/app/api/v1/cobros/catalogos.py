"""Catálogos para la pantalla de cobro (conceptos de ingreso, CU-03 2b)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.cobros import ConceptoSalida
from app.services.cobros import comunes as servicio

router = APIRouter(prefix="/api/v1", tags=["Cobros"])


@router.get("/conceptos", response_model=list[ConceptoSalida])
def listar_conceptos_ingreso(
    sesion: SesionActual = Depends(require_permiso("registrar_cobros")),
    db: Session = Depends(get_db),
) -> list[ConceptoSalida]:
    """Conceptos de ingreso activos (conexión, reconexión, tarifa, …)."""
    return [
        ConceptoSalida(id_concepto=c.id_concepto, nombre=c.nombre)
        for c in servicio.conceptos_ingreso(db)
    ]
