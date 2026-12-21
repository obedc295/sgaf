"""Rutas del archivo documental (RF-15, Fase 11).

Todo el módulo exige `gestionar_documentos` (el mismo permiso que oculta o
muestra la sección del menú, D-033): el backend sigue siendo la autoridad.
El archivo vive en almacenamiento privado y la descarga verifica junta (D-021).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.documentos import (
    DocumentoEntrada,
    DocumentoListadoSalida,
    DocumentoSalida,
    TipoDocumentoSalida,
)
from app.services.documentos import documentos as servicio

router = APIRouter(prefix="/api/v1", tags=["Documentos"])

GESTIONAR = require_permiso("gestionar_documentos")

TIPO_CONTENIDO = {
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}


@router.get("/documentos/tipos", response_model=list[TipoDocumentoSalida])
def listar_tipos_documento(
    sesion: SesionActual = Depends(GESTIONAR),
    db: Session = Depends(get_db),
) -> list[TipoDocumentoSalida]:
    """Catálogo global de tipos de documento (ACTA, CONVENIO, PLANO, …)."""
    return servicio.tipos_documento(db)


@router.get("/documentos", response_model=DocumentoListadoSalida)
def listar_documentos(
    q: str | None = Query(default=None, max_length=100),
    id_tipo_documento: int | None = None,
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(GESTIONAR),
    db: Session = Depends(get_db),
) -> DocumentoListadoSalida:
    """RF-15: documentos de la junta con búsqueda y filtro por tipo."""
    assert sesion.junta_id is not None
    return servicio.listar_documentos(
        db,
        sesion.junta_id,
        q=q,
        id_tipo_documento=id_tipo_documento,
        pagina=pagina,
        por_pagina=por_pagina,
    )


@router.post(
    "/documentos",
    status_code=status.HTTP_201_CREATED,
    response_model=DocumentoSalida,
)
async def crear_documento(
    datos: Annotated[str, Form()],
    archivo: Annotated[UploadFile, File()],
    sesion: SesionActual = Depends(GESTIONAR),
    db: Session = Depends(get_db),
) -> DocumentoSalida:
    """RF-15: registra metadatos y archivo en una sola operación."""
    assert sesion.junta_id is not None
    entrada = DocumentoEntrada.model_validate_json(datos)
    contenido = await archivo.read()
    return servicio.crear_documento(
        db,
        sesion.junta_id,
        sesion.id_usuario,
        entrada,
        archivo.filename or "documento",
        contenido,
        archivo.content_type,
    )


@router.patch("/documentos/{id_documento}", response_model=DocumentoSalida)
def modificar_documento(
    id_documento: int,
    datos: DocumentoEntrada,
    sesion: SesionActual = Depends(GESTIONAR),
    db: Session = Depends(get_db),
) -> DocumentoSalida:
    """Edita tipo, número, título, fecha o descripción (con auditoría)."""
    assert sesion.junta_id is not None
    return servicio.modificar_documento(db, sesion.junta_id, sesion.id_usuario, id_documento, datos)


@router.post("/documentos/{id_documento}/archivo", response_model=DocumentoSalida)
async def reemplazar_archivo(
    id_documento: int,
    archivo: Annotated[UploadFile, File()],
    sesion: SesionActual = Depends(GESTIONAR),
    db: Session = Depends(get_db),
) -> DocumentoSalida:
    """Sustituye el archivo del documento (mismo límite y formatos)."""
    assert sesion.junta_id is not None
    contenido = await archivo.read()
    return servicio.reemplazar_archivo(
        db,
        sesion.junta_id,
        sesion.id_usuario,
        id_documento,
        archivo.filename or "documento",
        contenido,
        archivo.content_type,
    )


@router.get("/documentos/{id_documento}/archivo")
def descargar_archivo(
    id_documento: int,
    sesion: SesionActual = Depends(GESTIONAR),
    db: Session = Depends(get_db),
) -> Response:
    """Descarga privada del documento (verifica junta y permiso)."""
    assert sesion.junta_id is not None
    contenido, nombre = servicio.abrir_documento(db, sesion.junta_id, id_documento)
    extension = "." + nombre.rsplit(".", 1)[-1].lower() if "." in nombre else ""
    media = TIPO_CONTENIDO.get(extension, "application/octet-stream")
    return Response(
        content=contenido,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{nombre}"'},
    )
