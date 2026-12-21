"""Rutas de informes, tablero y exportaciones (Fase 10)."""

from __future__ import annotations

from fastapi import APIRouter

from . import informes

router = APIRouter()
router.include_router(informes.router)
