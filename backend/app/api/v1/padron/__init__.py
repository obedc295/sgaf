"""Rutas del padrón (CU-02): agrupa los routers por recurso.

Los routers de cada módulo declaran su propio `prefix="/api/v1"` y `tags`,
por lo que este agregador no lleva prefijo (evitaría `/api/v1/api/v1`). Las
rutas solo validan la entrada (esquemas + permisos) y delegan la lógica en
`app.services.padron`.
"""

from __future__ import annotations

from fastapi import APIRouter

from . import abonados, conexiones, lugares, personas

router = APIRouter()
router.include_router(lugares.router)
router.include_router(personas.router)
router.include_router(abonados.router)
router.include_router(conexiones.router)
