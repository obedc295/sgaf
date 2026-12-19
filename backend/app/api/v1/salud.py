"""Chequeo público de vida de la API (sin datos)."""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/api/v1", tags=["Sistema"])


@router.get("/salud")
def salud() -> dict[str, str]:
    """Estado del servicio para el monitoreo y el despliegue."""
    return {"estado": "ok"}
