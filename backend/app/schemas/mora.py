"""Esquemas de mora y estado de cuenta (CU-04, RF-05, RF-13).

Ningún monto se almacena: el servidor lo calcula desde mensualidades,
ingresos y configuración de la junta en el momento de la consulta.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field

from .cobros import MesAnio
from .personas import PersonaSalida

# ---------------------------------------------------------- listado de mora


class FiltroMorosos(BaseModel):
    """Filtros del listado de morosos (CU-04 flujo 3–5)."""

    estado: str | None = Field(default=None, max_length=30)
    id_lugar: int | None = None
    min_meses_vencidos: int | None = Field(default=None, ge=0, le=600)
    pagina: int = Field(default=1, ge=1)
    por_pagina: int = Field(default=20, ge=1, le=100)


class MorosoFila(BaseModel):
    """Conexión activa con su deuda: clave, titular, lugar y estado."""

    id_pegue: int
    clave: str | None
    titular: PersonaSalida | None
    ubicacion: str | None
    estado: str
    meses_vencidos: int
    monto_adeudado: Decimal


class MorosoListadoSalida(BaseModel):
    """Listado de morosos con totales y el umbral aplicado (D-049)."""

    items: list[MorosoFila]
    total: int
    total_adeudado: Decimal
    total_morosos: int
    umbral_meses: int
    periodo_actual: str


# ------------------------------------------------------- estado de cuenta


class TitularEstadoCuenta(BaseModel):
    """Titular vigente o anterior de la conexión (RF-04)."""

    persona: PersonaSalida
    fecha_inicio: date
    fecha_fin: date | None
    vigente: bool
    motivo: str | None


class TareaEstadoCuenta(BaseModel):
    descripcion: str
    valor_equivalente: Decimal
    fecha: date


class CorteEstadoCuenta(BaseModel):
    fecha_corte: date
    motivo: str | None
    fecha_reconexion: date | None


class MesEstadoCuenta(BaseModel):
    """Casilla de la cuadrícula del Libro de Recaudaciones (CU-04 1a)."""

    mes: int
    estado: str  # PAGADA | PENDIENTE | SIN_GENERAR
    monto: Decimal | None = None
    fecha_pago: date | None = None
    numero_recibo: int | None = None
    anulado: bool = False


class ResumenEstadoCuenta(BaseModel):
    """Totales del año y de la deuda general de la conexión."""

    pagado_en_anio: Decimal
    pendiente_en_anio: Decimal
    adeudado_total: Decimal
    meses_vencidos: int
    generado_hasta: str | None
    ultimo_mes_pagado: MesAnio | None


class ResumenAbonados(BaseModel):
    """Estado de las conexiones activas: al día, moroso o cortada."""

    total_conexiones: int
    al_dia: int
    moroso: int
    cortada: int
    monto_adeudado: Decimal


class EstadoCuentaSalida(BaseModel):
    """Estado de cuenta de una conexión para un año (CU-04 flujo 1a)."""

    id_pegue: int
    clave: str | None
    anio: int
    estado: str
    cortada: bool
    ubicacion: str | None
    num_personas: int | None
    costo_conexion: Decimal
    saldo_conexion: Decimal
    tareas: list[TareaEstadoCuenta]
    titulares: list[TitularEstadoCuenta]
    cortes: list[CorteEstadoCuenta]
    meses: list[MesEstadoCuenta]
    resumen: ResumenEstadoCuenta
    umbral_meses: int
