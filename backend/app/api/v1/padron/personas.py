"""Rutas de personas del padrón: búsqueda para elegir titular o conexión."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.personas import PersonaListadoSalida
from app.services.padron import personas as servicio

router = APIRouter(prefix="/api/v1", tags=["Padrón"])


@router.get("/personas", response_model=PersonaListadoSalida)
def listar_personas(
    q: str | None = Query(default=None, max_length=100),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> PersonaListadoSalida:
    """Búsqueda de personas de la junta (elegir titular, conexión extra)."""
    assert sesion.junta_id is not None
    return servicio.listar_personas(db, sesion.junta_id, q, pagina, por_pagina)
