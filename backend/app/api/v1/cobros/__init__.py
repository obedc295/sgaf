"""Rutas de cobros (CU-03): tarifas, mensualidades, cobro, recibos y
verificación pública de recibos (D-086).

Cada módulo declara su `prefix="/api/v1"` y `tags` en su propio `APIRouter`;
este agregador solo los junta sin prefijo para no duplicar `/api/v1`.
"""

from __future__ import annotations

from fastapi import APIRouter

from . import catalogos, cobros, ingresos, mensualidades, recibos, tarifas, verificacion

router = APIRouter()
router.include_router(tarifas.router)
router.include_router(catalogos.router)
router.include_router(mensualidades.router)
router.include_router(cobros.router)
router.include_router(recibos.router)
router.include_router(ingresos.router)
router.include_router(verificacion.router)
