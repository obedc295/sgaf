"""Rutas de la importación inicial de padrón desde Excel/CSV (Fase 11).

Exige `importar_datos` (sembrado desde la Fase 03). Dos pasos: vista previa
que solo valida y carga definitiva que revalida en el servidor y confirma la
operación. El navegador nunca decide qué se inserta (D-0xx: el servidor es la
autoridad; la vista previa es información, no autorización).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.importaciones import (
    ColumnasImportacion,
    MapeoImportacion,
    ResultadoImportacion,
    VistaPreviaImportacion,
)
from app.services.importaciones import padron as servicio

router = APIRouter(prefix="/api/v1", tags=["Importación"])

IMPORTAR = require_permiso("importar_datos")


async def _datos_archivo(
    archivo: Annotated[UploadFile, File()],
    mapeo: Annotated[str, Form()],
) -> tuple[str, bytes, MapeoImportacion]:
    contenido = await archivo.read()
    modelo = MapeoImportacion.model_validate_json(mapeo)
    return archivo.filename or "archivo", contenido, modelo


@router.post("/importaciones/padron/columnas", response_model=ColumnasImportacion)
async def columnas_padron(
    archivo: Annotated[UploadFile, File()],
    sesion: SesionActual = Depends(IMPORTAR),
) -> ColumnasImportacion:
    """Encabezados detectados y mapeo sugerido (primer paso de la interfaz)."""
    assert sesion.junta_id is not None
    contenido = await archivo.read()
    return servicio.columnas_archivo(archivo.filename or "archivo", contenido)


@router.post("/importaciones/padron/vista-previa", response_model=VistaPreviaImportacion)
async def vista_previa_padron(
    archivo: Annotated[UploadFile, File()],
    mapeo: Annotated[str, Form()],
    sesion: SesionActual = Depends(IMPORTAR),
    db: Session = Depends(get_db),
) -> VistaPreviaImportacion:
    """Valida el archivo sin insertar nada (columnas, filas y duplicados)."""
    assert sesion.junta_id is not None
    nombre, contenido, modelo = await _datos_archivo(archivo, mapeo)
    return servicio.vista_previa(db, sesion.junta_id, nombre, contenido, modelo)


@router.post("/importaciones/padron", response_model=ResultadoImportacion)
async def importar_padron(
    archivo: Annotated[UploadFile, File()],
    mapeo: Annotated[str, Form()],
    confirmar: Annotated[str, Form()] = "no",
    sesion: SesionActual = Depends(IMPORTAR),
    db: Session = Depends(get_db),
) -> ResultadoImportacion:
    """Carga definitiva: exige confirmación explícita (`confirmar=true`)."""
    assert sesion.junta_id is not None
    if confirmar != "true":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirme la importación antes de ejecutar la carga.",
        )
    nombre, contenido, modelo = await _datos_archivo(archivo, mapeo)
    return servicio.importar(db, sesion.junta_id, sesion.id_usuario, nombre, contenido, modelo)
