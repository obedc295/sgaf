"""Rutas del padrón (CU-02): agrupa los routers por recurso bajo `/api/v1`.

Los routers de cada módulo definen rutas relativas (`/abonados`, …) y el
prefijo `/api/v1` se aplica una sola vez aquí. Las rutas solo validan la
entrada (esquemas + permisos) y delegan la lógica en `app.services.padron`.
"""

from __future__ import annotations

from fastapi import APIRouter

from . import abonados, conexiones, lugares, personas

router = APIRouter(prefix="/api/v1")
router.include_router(lugares.router)
router.include_router(personas.router)
router.include_router(abonados.router)
router.include_router(conexiones.router)
