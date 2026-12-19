"""Rutas de comprobantes de respaldo (CU-05 3, 3a/3b, RNF-04, D-021).

El archivo adjunto se sube/baja siempre por endpoints autenticados que
verifican junta y permiso: no existe URL pública.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso, require_permiso_alguno
from app.schemas.egresos import (
    ArchivoComprobanteSalida,
    ComprobanteEntrada,
    ComprobanteListadoSalida,
    ComprobanteSalida,
    TipoComprobanteSalida,
)
from app.services.contabilidad import egresos as servicio

router = APIRouter(prefix="/api/v1", tags=["Egresos"])

ESCRITURA = require_permiso("gestionar_egresos")
LECTURA = require_permiso_alguno("gestionar_egresos", "ver_informes")

TIPO_CONTENIDO = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}


@router.get("/comprobantes/tipos", response_model=list[TipoComprobanteSalida])
def listar_tipos_comprobante(
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> list[TipoComprobanteSalida]:
    """Catálogo de tipos de comprobante (configurable por junta)."""
    return servicio.tipos_comprobante(db)


@router.get("/comprobantes", response_model=ComprobanteListadoSalida)
def listar_comprobantes(
    q: str | None = Query(default=None, max_length=100),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ComprobanteListadoSalida:
    """Comprobantes de la junta para reutilizar uno existente (3a/8a)."""
    assert sesion.junta_id is not None
    return servicio.listar_comprobantes(
        db, sesion.junta_id, q=q, pagina=pagina, por_pagina=por_pagina
    )


@router.post(
    "/comprobantes",
    status_code=status.HTTP_201_CREATED,
    response_model=ComprobanteSalida,
)
def crear_comprobante(
    datos: ComprobanteEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ComprobanteSalida:
    """CU-05 paso 3: registra el comprobante de respaldo (RNF-04)."""
    assert sesion.junta_id is not None
    return servicio.crear_comprobante(db, sesion.junta_id, sesion.id_usuario, datos)


@router.post("/comprobantes/{id_comprobante}/archivo", response_model=ArchivoComprobanteSalida)
async def subir_archivo(
    id_comprobante: int,
    archivo: UploadFile = File(...),
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ArchivoComprobanteSalida:
    """Adjunta la foto o PDF del comprobante (límite 5 MB, D-021)."""
    assert sesion.junta_id is not None
    contenido = await archivo.read()
    return servicio.guardar_archivo(
        db,
        sesion.junta_id,
        sesion.id_usuario,
        id_comprobante,
        archivo.filename or "adjunto",
        contenido,
        archivo.content_type,
    )


@router.get("/comprobantes/{id_comprobante}/archivo")
def descargar_archivo(
    id_comprobante: int,
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> Response:
    """Descarga el adjunto del comprobante (privado, verifica junta)."""
    assert sesion.junta_id is not None
    contenido, nombre = servicio.abrir_archivo(db, sesion.junta_id, id_comprobante)
    extension = "." + nombre.rsplit(".", 1)[-1].lower() if "." in nombre else ""
    media = TIPO_CONTENIDO.get(extension, "application/octet-stream")
    return Response(
        content=contenido,
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{nombre}"'},
    )
