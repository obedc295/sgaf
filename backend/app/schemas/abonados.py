"""Esquemas de abonados: alta en un paso, listado y ficha (CU-02)."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field

from .conexiones import ConexionSalida
from .lugares import LugarEntrada
from .personas import PersonaSalida


class AbonadoFila(BaseModel):
    persona: PersonaSalida
    conexiones: list[ConexionSalida]


class TotalesPadron(BaseModel):
    personas: int
    conexiones: int
    activas: int
    cortadas: int
    sin_personas: int


class AbonadoListadoSalida(BaseModel):
    items: list[AbonadoFila]
    total: int
    totales: TotalesPadron


class AbonadoDetalleSalida(BaseModel):
    persona: PersonaSalida
    conexiones: list[ConexionSalida]


class AbonadoNuevoEntrada(BaseModel):
    """Alta en un paso: persona + conexión + titular vigente (CU-02, 3–8)."""

    nombre_completo: str = Field(min_length=1, max_length=200)
    identidad: str | None = Field(default=None, max_length=30)
    telefono: str | None = Field(default=None, max_length=30)
    num_personas: int | None = Field(default=None, ge=1)
    id_lugar: int | None = None
    lugar_nuevo: LugarEntrada | None = None
    costo_conexion: Decimal = Field(default=Decimal("0"), ge=0)
    fecha_instalacion: date | None = None
    # Aviso de posible duplicado por nombre (CU-02 4b): confirmar para crear.
    forzar_duplicado: bool = False
