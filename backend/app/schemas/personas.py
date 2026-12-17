"""Esquemas de personas del padrón (CU-02).

La clave única del abonado (RF-01) es `personas.id_persona`; la API la
expone como `clave` con formato `A-00001` (D-036).
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class PersonaSalida(BaseModel):
    id_persona: int
    clave: str
    nombre_completo: str
    identidad: str | None
    telefono: str | None


class PersonaPatchEntrada(BaseModel):
    nombre_completo: str | None = Field(default=None, min_length=1, max_length=200)
    identidad: str | None = Field(default=None, max_length=30)
    telefono: str | None = Field(default=None, max_length=30)


class PersonaListadoSalida(BaseModel):
    """Resultados de búsqueda de personas (elegir titular, conexión extra)."""

    items: list[PersonaSalida]
    total: int
