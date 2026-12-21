"""Rutas de egresos y contabilidad (CU-05): agrupa los routers por recurso.

Cada módulo declara su `prefix="/api/v1"` y `tags` en su propio
`APIRouter`; este agregador solo los junta sin prefijo (D-048).
"""

from __future__ import annotations

from fastapi import APIRouter

from . import cierres, comprobantes, conciliaciones, egresos

router = APIRouter()
router.include_router(comprobantes.router)
router.include_router(egresos.router)
router.include_router(cierres.router)
router.include_router(conciliaciones.router)
