"""Rutas de mora y estado de cuenta (CU-04): agrupa los routers por recurso.

Cada módulo declara su `prefix="/api/v1"` y `tags` en su propio `APIRouter`;
este agregador solo los junta sin prefijo (D-048).
"""

from __future__ import annotations

from fastapi import APIRouter

from . import estado_cuenta, morosos

router = APIRouter()
router.include_router(morosos.router)
router.include_router(estado_cuenta.router)
