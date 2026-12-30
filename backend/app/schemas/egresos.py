"""Esquemas de egresos, comprobantes y contabilidad (CU-05, RF-09…RF-12).

Todo monto es `Decimal` (nunca float). El navegador envía los datos de
captura; los totales del control mensual y el saldo final los calcula el
servidor en el momento de la consulta.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from .mora import ResumenAbonados

# ---------------------------------------------------------- comprobantes


class TipoComprobanteSalida(BaseModel):
    """Fila del catálogo `tipos_comprobante` (configurable por junta)."""

    id_tipo_comprobante: int
    nombre: str


class ComprobanteEntrada(BaseModel):
    """Alta de comprobante de respaldo (CU-05 paso 3; RNF-04)."""

    id_tipo_comprobante: int = Field(ge=1)
    numero_documento: str | None = Field(default=None, max_length=50)
    proveedor: str | None = Field(default=None, max_length=200)
    fecha: date


class ComprobanteSalida(BaseModel):
    id_comprobante: int
    id_tipo_comprobante: int
    tipo: str
    numero_documento: str | None
    proveedor: str | None
    fecha: date
    archivo: bool
    creado_en: datetime
    creado_por: int


class ComprobanteListadoSalida(BaseModel):
    """Comprobantes recientes de la junta (para reutilizar uno existente)."""

    items: list[ComprobanteSalida]
    total: int


# ---------------------------------------------------------------- egresos


class EgresoEntrada(BaseModel):
    """Alta de egreso (CU-05 paso 4): exige comprobante (RNF-04).

    Se envía `id_comprobante` (reutiliza uno existente de la misma junta,
    comprobante compartido 3a/8a) **o** `comprobante` para crearlo en el
    mismo acto; exactamente uno de los dos, lo valida el servicio.
    """

    id_concepto: int = Field(ge=1)
    monto: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    fecha: date
    descripcion: str = Field(min_length=1, max_length=500)
    beneficiario: str | None = Field(default=None, max_length=200)
    id_comprobante: int | None = Field(default=None, ge=1)
    comprobante: ComprobanteEntrada | None = None


class EgresoSalida(BaseModel):
    id_egreso: int
    id_concepto: int
    concepto: str
    id_comprobante: int
    comprobante: ComprobanteSalida
    monto: Decimal
    fecha: date
    descripcion: str
    beneficiario: str | None
    autorizado_por: int
    autorizado_por_nombre: str | None
    creado_en: datetime
    creado_por: int
    anulado_en: datetime | None
    anulado_por: int | None
    motivo_anulacion: str | None
    vigente: bool


class FiltroEgresos(BaseModel):
    """Filtros de consulta de egresos (CU-05 2b)."""

    fecha_desde: date | None = None
    fecha_hasta: date | None = None
    id_concepto: int | None = None
    proveedor: str | None = Field(default=None, max_length=200)
    id_comprobante: int | None = None
    pagina: int = Field(default=1, ge=1)
    por_pagina: int = Field(default=20, ge=1, le=100)


class TotalConcepto(BaseModel):
    """Total de egresos vigentes por tipo de gasto (RF-10)."""

    id_concepto: int
    concepto: str
    monto: Decimal
    cantidad: int


class EgresoListadoSalida(BaseModel):
    items: list[EgresoSalida]
    total: int
    total_vigentes: Decimal
    total_anulados: Decimal
    totales_por_concepto: list[TotalConcepto]


class AnulacionEgresoEntrada(BaseModel):
    """Motivo obligatorio para anular un egreso registrado por error."""

    motivo: str = Field(min_length=3, max_length=300)


class AnulacionEgresoSalida(BaseModel):
    """Resultado de la anulación: el egreso se conserva, no se borra."""

    id_egreso: int
    fecha: date
    monto: Decimal
    anulado_en: datetime
    motivo_anulacion: str


class ArchivoComprobanteSalida(BaseModel):
    """Confirmación de un adjunto del comprobante (D-021, privado)."""

    id_comprobante: int
    archivo: bool
    nombre_archivo: str | None


# ----------------------------------------------------------- contabilidad


class MovimientosPeriodo(BaseModel):
    """Totales de un tipo de movimiento en el período (vigentes y anulados)."""

    vigentes_cantidad: int
    vigentes_monto: Decimal
    anulados_cantidad: int
    anulados_monto: Decimal


class MovimientoControl(BaseModel):
    """Fila del Control de Ingresos y Egresos: número, descripción y monto (RF-11)."""

    numero: int
    fecha: date
    tipo: str  # INGRESO | EGRESO
    descripcion: str
    monto: Decimal
    anulado: bool
    referencia: str | None  # Recibo No. … / Comprobante …
    motivo_anulacion: str | None = None


class ControlMensualSalida(BaseModel):
    """Control de ingresos y egresos del período (RF-11, RNF-07)."""

    anio: int
    mes: int
    periodo: str
    estado: str
    saldo_inicial: Decimal | None
    ingresos: MovimientosPeriodo
    egresos: MovimientosPeriodo
    saldo_final: Decimal | None
    cerrado_en: datetime | None
    notas_aclaratorias: str | None
    abonados: ResumenAbonados
    movimientos: list[MovimientoControl] = Field(default_factory=list)
    contabilidad_inicio_anio: int | None = None
    contabilidad_inicio_mes: int | None = None
    es_previo_inicio: bool = False
    es_primer_periodo: bool = False
    puede_editar_saldo_inicial: bool = False
    puede_cambiar_inicio: bool = False
    mes_finalizado: bool = False
    mes_anterior_cerrado: bool = True
    mes_anterior_periodo: str | None = None
    motivo_bloqueo_cierre: str | None = None
    puede_reabrir: bool = False
    motivo_bloqueo_reapertura: str | None = None


class EstadoMes(BaseModel):
    anio: int
    mes: int
    estado: str
    cerrado_en: datetime | None
    es_previo_inicio: bool = False


class EstadosMesesSalida(BaseModel):
    """Estado (abierto/cerrado) de los meses de un año (CU-05 paso 1)."""

    anio: int
    contabilidad_inicio_anio: int | None = None
    contabilidad_inicio_mes: int | None = None
    puede_cambiar_inicio: bool = False
    meses: list[EstadoMes]


class SaldoInicialEntrada(BaseModel):
    """Saldo con el que inicia el primer período (lo digita la junta)."""

    anio: int = Field(ge=1900, le=2200)
    mes: int = Field(ge=1, le=12)
    saldo: Decimal = Field(max_digits=14, decimal_places=2)


class CierreEntrada(BaseModel):
    """Cierre del mes con notas aclaratorias (CU-05 2e)."""

    anio: int = Field(ge=1900, le=2200)
    mes: int = Field(ge=1, le=12)
    notas_aclaratorias: str | None = Field(default=None, max_length=2000)


class CierreSalida(BaseModel):
    id_cierre: int
    anio: int
    mes: int
    saldo_inicial: Decimal
    saldo_final: Decimal
    notas_aclaratorias: str | None
    cerrado_en: datetime
    trasladado_a: str | None


class ReaperturaEntrada(BaseModel):
    """Motivo obligatorio para reabrir el último período cerrado (mínimo 20 caracteres)."""

    motivo: str = Field(min_length=20, max_length=2000)

    @field_validator("motivo")
    @classmethod
    def motivo_no_vacio(cls, v: str) -> str:
        texto = v.strip()
        if len(texto) < 20:
            raise ValueError("El motivo debe tener al menos 20 caracteres.")
        return texto


class ReaperturaSalida(BaseModel):
    id_cierre: int
    anio: int
    mes: int
    periodo: str
    estado: str
    saldo_final_anterior: Decimal | None
    motivo: str
