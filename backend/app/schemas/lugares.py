"""Esquemas de lugares: jerarquía de ubicaciones del padrón (D-009)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class LugarEntrada(BaseModel):
    ubicacion: str = Field(min_length=1, max_length=200)
    tipo_lugar: str = Field(default="SECTOR", min_length=1, max_length=30)
    id_lugar_padre: int | None = None
    latitud: float | None = None
    longitud: float | None = None


class LugarSalida(BaseModel):
    id_lugar: int
    ubicacion: str
    tipo_lugar: str
    id_lugar_padre: int | None
    latitud: float | None
    longitud: float | None
