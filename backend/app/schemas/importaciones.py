"""Esquemas de la importación inicial de padrón desde Excel/CSV (Fase 11).

Reglas de `docs/BUSINESS_RULES.md` («Importación inicial»): mapeo de
columnas, vista previa con validación y duplicados, confirmación explícita
antes de insertar y reporte de resultado. El servidor vuelve a validar en la
carga definitiva: la vista previa nunca es la autorización (D-0xx).
"""

from __future__ import annotations

from pydantic import BaseModel, Field

# Campos que el archivo puede aportar para dar de alta un abonado (CU-02).
CAMPOS_PADRON: tuple[str, ...] = (
    "nombre_completo",
    "identidad",
    "telefono",
    "num_personas",
    "lugar",
    "costo_conexion",
    "fecha_instalacion",
)

# Campos obligatorios para poder crear la conexión (el alta exige lugar).
CAMPOS_OBLIGATORIOS: tuple[str, ...] = ("nombre_completo", "lugar")

ESTADOS_FILA = ("lista", "duplicada", "error")


class MapeoImportacion(BaseModel):
    """Mapeo campo del padrón → columna del archivo (None = no importar)."""

    mapeo: dict[str, str | None] = Field(default_factory=dict)

    def columna_de(self, campo: str) -> str | None:
        return self.mapeo.get(campo)


class ColumnasImportacion(BaseModel):
    """Encabezados detectados en el archivo y mapeo sugerido por el servidor."""

    archivo_nombre: str
    columnas: list[str]
    mapeo: dict[str, str | None]


class FilaImportacion(BaseModel):
    """Estado de una fila de datos después de validarla (número 1-based)."""

    fila: int
    estado: str
    datos: dict[str, str | None]
    mensajes: list[str] = Field(default_factory=list)


class VistaPreviaImportacion(BaseModel):
    """Resultado de la validación sin escribir nada (vista previa)."""

    archivo_nombre: str
    columnas: list[str]
    mapeo: dict[str, str | None]
    filas_total: int
    listas: int
    duplicadas: int
    con_error: int
    filas: list[FilaImportacion]


class ResultadoImportacion(BaseModel):
    """Resumen de la carga definitiva: qué se insertó y qué se omitió."""

    archivo_nombre: str
    archivo_origen: str
    filas_total: int
    insertadas: int
    duplicadas: int
    con_error: int
    filas: list[FilaImportacion]
