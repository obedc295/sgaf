"""Rutas del estado de cuenta (CU-04 flujo 1a)."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso_alguno
from app.schemas.mora import EstadoCuentaSalida
from app.services.cobros import mora as servicio
from app.services.padron import conexiones as servicio_conexiones

router = APIRouter(prefix="/api/v1", tags=["Mora"])

# Mismo criterio de lectura que los recibos (D-046): quien consulta mora
# puede buscar la conexión aunque su rol no tenga permiso de padrón.
LECTURA = require_permiso_alguno("ver_estado_cuenta", "registrar_cobros")


@router.get("/estado-cuenta", response_model=EstadoCuentaSalida)
def estado_cuenta(
    id_pegue: int = Query(..., ge=1),
    anio: int | None = Query(default=None, ge=1900, le=2200),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> EstadoCuentaSalida:
    """Situación de pagos de una conexión en un año (sin modificar datos)."""
    assert sesion.junta_id is not None
    return servicio.estado_cuenta(
        db, sesion.junta_id, id_pegue, anio if anio is not None else date.today().year
    )


@router.get("/estado-cuenta/conexiones")
def buscar_conexiones(
    q: str | None = Query(default=None, max_length=100),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> dict:
    """Búsqueda para abrir el estado de cuenta de una conexión (R3)."""
    assert sesion.junta_id is not None
    return servicio_conexiones.listar_conexiones(
        db,
        sesion.junta_id,
        q=q,
        estado=None,
        id_lugar=None,
        sin_personas=False,
        cortado=False,
        pagina=pagina,
        por_pagina=por_pagina,
    )
