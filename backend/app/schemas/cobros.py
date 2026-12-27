"""Esquemas de tarifas, mensualidades, cobros y recibos (CU-03, RF-05…RF-17).

Todo monto es `Decimal`: el navegador nunca envía el total que se cobra,
solo las selecciones; el servidor recalcula (regla de negocio).
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from .personas import PersonaSalida

# ------------------------------------------------------------------ tarifas


class TarifaEntrada(BaseModel):
    descripcion: str = Field(min_length=1, max_length=200)
    cargo_base: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    valor_x_persona: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    vigente_desde: date


class TarifaSalida(BaseModel):
    id_tarifa: int
    descripcion: str
    cargo_base: Decimal
    valor_x_persona: Decimal
    vigente_desde: date
    activa: bool


# ------------------------------------------------------ generación (CU-03 2a)


class PeriodoEntrada(BaseModel):
    anio: int = Field(ge=1900, le=2200)
    mes: int = Field(ge=1, le=12)
    dia: int = Field(default=1, ge=1, le=31)


class PeriodoMonto(BaseModel):
    anio: int
    mes: int
    monto: Decimal


class MesAnio(BaseModel):
    """Período año/mes sin monto."""

    anio: int
    mes: int


class GeneracionPreviewSalida(BaseModel):
    """Cuántas mensualidades se crearían y por cuánto (antes de confirmar)."""

    anio: int
    mes: int
    a_crear: int
    ya_existentes: int
    sin_personas: int
    anteriores_al_alta: int
    total: Decimal
    monto_minimo: Decimal | None
    monto_maximo: Decimal | None


class GeneracionSalida(BaseModel):
    anio: int
    mes: int
    creadas: int
    ya_existentes: int
    sin_personas: int
    anteriores_al_alta: int
    total: Decimal


# ------------------------------------------------------------ cobro (CU-03)


class MensualidadPendiente(BaseModel):
    id_mensualidad: int
    anio: int
    mes: int
    monto: Decimal


class CobroConexionSalida(BaseModel):
    """Pantalla de cobro de una conexión: pendientes y datos para decidir."""

    id_pegue: int
    estado: str
    cortada: bool
    num_personas: int | None
    ubicacion: str | None
    costo_conexion: Decimal
    saldo_conexion: Decimal
    titular: PersonaSalida | None
    tarifa: TarifaSalida | None
    pendientes: list[MensualidadPendiente]
    total_pendiente: Decimal
    ultimo_mes_pagado: MesAnio | None


class CobroEntrada(BaseModel):
    """Cobro de mensualidades completas (nunca parciales) + adelantados."""

    id_pegue: int
    mensualidades: list[int] = Field(default_factory=list, max_length=120)
    adelantados: int = Field(default=0, ge=0, le=60)
    nombre_pagador: str = Field(min_length=1, max_length=200)
    fecha: date
    medio: Literal["EFECTIVO"] = "EFECTIVO"


class CobroPreviewSalida(BaseModel):
    """Total recalculado por el servidor antes de confirmar el cobro."""

    mensualidades: list[PeriodoMonto]
    adelantados: list[PeriodoMonto]
    total: Decimal


class IngresoSalida(BaseModel):
    id_ingreso: int
    fecha: date
    monto: Decimal
    concepto: str
    nombre_pagador: str
    id_pegue: int | None
    anulado: bool


class ReciboSalida(BaseModel):
    id_recibo: int
    id_ingreso: int
    numero: int
    fecha_emision: date
    nombre_pagador: str
    monto: Decimal
    concepto: str
    id_pegue: int | None
    archivo_disponible: bool
    anulado: bool
    motivo_anulacion: str | None
    mensualidades: list[PeriodoMonto]
    codigo_verificacion: str | None = None
    titular_id_persona: int | None = None
    titular_nombre: str | None = None
    titular_telefono: str | None = None


class CobroResultadoSalida(BaseModel):
    ingreso: IngresoSalida
    recibo: ReciboSalida
    archivo_disponible: bool


class VerificacionReciboSalida(BaseModel):
    """Respuesta pública del QR (D-086): solo lo que va impreso en el papel.

    Sin identidad, teléfono, ubicación ni saldo: el código aleatorio es la
    credencial del enlace y el objetivo es comparar el recibo físico.
    """

    estado: Literal["VIGENTE", "ANULADO"]
    numero: int
    fecha_emision: date
    monto: Decimal
    concepto: str
    mensualidades: list[PeriodoMonto]
    nombre_pagador: str
    nombre_titular: str | None


class ReciboFila(BaseModel):
    id_recibo: int
    id_ingreso: int
    numero: int
    fecha_emision: date
    nombre_pagador: str
    monto: Decimal
    concepto: str
    archivo_disponible: bool
    anulado: bool
    motivo_anulacion: str | None
    codigo_verificacion: str | None = None
    titular_id_persona: int | None = None
    titular_nombre: str | None = None
    titular_telefono: str | None = None


class ReciboListadoSalida(BaseModel):
    items: list[ReciboFila]
    total: int


# ------------------------------------------- conexión, tareas (CU-03 2b, 2c)


class ConceptoSalida(BaseModel):
    """Concepto de ingreso activo (para cobrar conexión/reconexión)."""

    id_concepto: int
    nombre: str


class PagoConexionEntrada(BaseModel):
    """Cobro en efectivo de conexión o reconexión (2b)."""

    id_pegue: int
    id_concepto: int
    monto: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    nombre_pagador: str = Field(min_length=1, max_length=200)
    fecha: date
    medio: Literal["EFECTIVO"] = "EFECTIVO"


class TareaEntrada(BaseModel):
    """Pago en especie del costo de conexión (2c): no genera recibo."""

    descripcion: str = Field(min_length=1, max_length=300)
    valor_equivalente: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    fecha: date


class ArchivoReciboSalida(BaseModel):
    id_recibo: int
    numero: int
    archivo_disponible: bool


# ------------------------------------------------- anulación (CU-03 2d)


class AnulacionEntrada(BaseModel):
    """Motivo obligatorio para anular un ingreso registrado por error."""

    motivo: str = Field(min_length=3, max_length=300)


class AnulacionSalida(BaseModel):
    """Resultado de la anulación: el ingreso se conserva, no se borra."""

    id_ingreso: int
    fecha: date
    monto: Decimal
    anulado_en: datetime
    motivo_anulacion: str
    mensualidades_liberadas: int
