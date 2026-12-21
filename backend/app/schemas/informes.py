"""Esquemas de informes, tablero y conciliación (Fase 10, RF-11…RF-14).

Los montos los calcula el servidor en el momento de la consulta (D-011,
D-053): aquí solo se define la forma de las respuestas. La conciliación
(CU-05 2f) compara el total del sistema con el de los talonarios sin
alterar los registros de recibos ni de ingresos.
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from .egresos import MovimientosPeriodo, TotalConcepto
from .mora import ResumenAbonados


class ResumenInicioSalida(BaseModel):
    """Indicadores del mes en curso para el tablero de Inicio."""

    periodo: str
    ingresos: MovimientosPeriodo
    egresos: MovimientosPeriodo
    saldo_inicial: Decimal | None
    saldo_final: Decimal | None
    abonados: ResumenAbonados


class InformeFinancieroSalida(BaseModel):
    """Informe Financiero General del período (RF-12)."""

    anio: int
    mes: int
    periodo: str
    estado: str
    cerrado_en: datetime | None
    notas_aclaratorias: str | None
    saldo_inicial: Decimal | None
    saldo_final: Decimal | None
    ingresos: MovimientosPeriodo
    ingresos_por_concepto: list[TotalConcepto]
    egresos: MovimientosPeriodo
    egresos_por_concepto: list[TotalConcepto]
    abonados: ResumenAbonados


# ----------------------------------------------------------- conciliación


class ConciliacionPreviewSalida(BaseModel):
    """Vista previa de la conciliación (CU-05 2f); no guarda nada."""

    fecha_desde: date
    fecha_hasta: date
    total_sistema: Decimal
    vigentes_cantidad: int
    anulados_cantidad: int
    anulados_monto: Decimal
    numeros_faltantes: list[int]
    ultima_conciliacion: date | None


class ConciliacionEntrada(BaseModel):
    """Registro de una conciliación (CU-05 2f paso final)."""

    fecha_desde: date
    fecha_hasta: date
    total_talonarios: Decimal = Field(max_digits=14, decimal_places=2, ge=0)
    observaciones: str | None = Field(default=None, max_length=2000)


class ConciliacionSalida(BaseModel):
    id_conciliacion: int
    fecha_desde: date
    fecha_hasta: date
    total_sistema: Decimal
    total_talonarios: Decimal
    diferencia: Decimal
    observaciones: str | None
    creado_en: datetime


class ConciliacionListadoSalida(BaseModel):
    items: list[ConciliacionSalida]
    total: int
