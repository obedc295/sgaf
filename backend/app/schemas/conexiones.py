"""Esquemas de conexiones (pegues), titulares, cortes y tareas (CU-02)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from .lugares import LugarEntrada
from .personas import PersonaSalida


class ConexionSalida(BaseModel):
    id_pegue: int
    estado: str
    cortada: bool
    ubicacion: str | None
    num_personas: int | None
    costo_conexion: Decimal
    fecha_instalacion: date | None
    titular: PersonaSalida | None


class TareaSalida(BaseModel):
    id_tarea: int
    descripcion: str
    valor_equivalente: Decimal
    fecha: date


class TitularidadSalida(BaseModel):
    id_titularidad: int
    id_persona: int
    nombre_persona: str
    fecha_inicio: date
    fecha_fin: date | None
    motivo: str | None


class CorteSalida(BaseModel):
    id_corte: int
    fecha_corte: date
    motivo: str | None
    fecha_reconexion: date | None


class ConexionDetalleSalida(BaseModel):
    pegue: ConexionSalida
    titularidades: list[TitularidadSalida]
    cortes: list[CorteSalida]
    tareas: list[TareaSalida]
    saldo_conexion: Decimal


class ConexionNuevaEntrada(BaseModel):
    """Conexión adicional para una persona ya registrada (CU-02 4a)."""

    id_persona: int
    num_personas: int | None = Field(default=None, ge=1)
    id_lugar: int | None = None
    lugar_nuevo: LugarEntrada | None = None
    costo_conexion: Decimal = Field(default=Decimal("0"), ge=0)
    fecha_instalacion: date | None = None


class ConexionPatchEntrada(BaseModel):
    """Edición de una conexión (CU-02 2a). `num_personas`/`id_lugar` pueden
    limpiarse enviándolos en null (distinguir con `model_fields_set`)."""

    num_personas: int | None = Field(default=None, ge=1)
    id_lugar: int | None = None
    costo_conexion: Decimal | None = Field(default=None, ge=0)
    estado: str | None = Field(default=None, min_length=1, max_length=30)
    # Desactivar con deuda o corte abierto exige confirmación (CU-02 2a).
    confirmar: bool = False


class CambioTitularEntrada(BaseModel):
    id_persona: int = Field(ge=1)
    fecha: date
    motivo: str = Field(min_length=1, max_length=300)


class CorteEntrada(BaseModel):
    fecha: date
    motivo: str = Field(min_length=1, max_length=300)


class ReconexionEntrada(BaseModel):
    fecha: date


class RegularizacionHistoricaEntrada(BaseModel):
    """Regularización histórica sin movimiento de caja (solo con respaldo físico)."""

    periodo_desde: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    periodo_hasta: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    referencia_documento: str = Field(min_length=1, max_length=100)
    fecha_documento: date
    motivo: str = Field(min_length=10, max_length=1000)


class RegularizacionHistoricaSalida(BaseModel):
    """Registro de auditoría de una regularización histórica."""

    id: int
    id_pegue: int
    periodo_desde: str
    periodo_hasta: str
    referencia_documento: str
    fecha_documento: date
    motivo: str
    creado_por: int
    creado_en: datetime
    estado: str = "ACTIVA"
    anulado_por: int | None = None
    anulado_en: datetime | None = None
    motivo_anulacion: str | None = None


class AnularRegularizacionEntrada(BaseModel):
    """Motivo obligatorio para anular una regularización histórica."""

    motivo: str = Field(min_length=10, max_length=1000)


class RegularizacionReporteFila(BaseModel):
    """Fila del reporte consolidado de regularizaciones históricas (sin caja)."""

    id: int
    id_pegue: int
    titular_nombre: str | None
    periodo_desde: str
    periodo_hasta: str
    meses_cubiertos: int
    monto_estimado: Decimal
    referencia_documento: str
    fecha_documento: date
    motivo: str
    estado: str
    creado_en: datetime
    anulado_en: datetime | None = None
    motivo_anulacion: str | None = None


class RegularizacionesReporteSalida(BaseModel):
    """Totales y listado consolidado de regularizaciones de la junta."""

    items: list[RegularizacionReporteFila]
    total_registros: int
    total_activos: int
    total_meses_cubiertos: int
    monto_estimado_total: Decimal
