"""Esquemas de documentos de la junta (RF-15, Fase 11).

Metadatos del archivo documental (actas, convenios, planos, facturas) y
catálogo `tipos_documento`. El archivo en sí nunca viaja en estos esquemas:
se sube/baja por endpoints privados con verificación de junta (D-021).
"""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, Field


class TipoDocumentoSalida(BaseModel):
    """Fila del catálogo global `tipos_documento` (D-025)."""

    id_tipo_documento: int
    nombre: str


class DocumentoEntrada(BaseModel):
    """Alta o edición de metadatos de un documento (RF-15)."""

    id_tipo_documento: int = Field(ge=1)
    titulo: str = Field(min_length=1, max_length=200)
    numero: str | None = Field(default=None, max_length=50)
    fecha_documento: date | None = None
    descripcion: str | None = Field(default=None, max_length=1000)


class DocumentoSalida(BaseModel):
    id_documento: int
    id_tipo_documento: int
    tipo: str
    numero: str | None
    titulo: str
    fecha_documento: date | None
    descripcion: str | None
    archivo: bool
    nombre_archivo: str | None
    creado_en: datetime
    creado_por: int


class DocumentoListadoSalida(BaseModel):
    items: list[DocumentoSalida]
    total: int
