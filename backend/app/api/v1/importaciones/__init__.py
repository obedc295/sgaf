"""Rutas de importación inicial (Fase 11): agrupa los routers por recurso.

Los routers declaran su `prefix="/api/v1"` y `tags`; este agregador solo
los junta (D-048).
"""

from __future__ import annotations

from fastapi import APIRouter

from . import padron

router = APIRouter()
router.include_router(padron.router)
