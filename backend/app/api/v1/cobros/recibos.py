"""Rutas de recibos (CU-03 2e, RF-07, RF-17): consulta, descarga y reintento."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso, require_permiso_alguno
from app.schemas.cobros import ArchivoReciboSalida, ReciboListadoSalida, ReciboSalida
from app.services.cobros import recibos as servicio

router = APIRouter(prefix="/api/v1", tags=["Cobros"])

# Fiscalía y presidencia revisan recibos con `ver_estado_cuenta`; tesorería
# emite y consulta con `registrar_cobros` (ROLES_AND_PERMISSIONS.md).
LECTURA = require_permiso_alguno("registrar_cobros", "ver_estado_cuenta")
ESCRITURA = require_permiso("registrar_cobros")


@router.get("/recibos", response_model=ReciboListadoSalida)
def buscar_recibos(
    q: str | None = Query(default=None, max_length=100),
    fecha: date | None = None,
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ReciboListadoSalida:
    """CU-03 2e: por número, pagador, abonado, concepto o fecha."""
    assert sesion.junta_id is not None
    return servicio.buscar_recibos(
        db,
        sesion.junta_id,
        q=q,
        fecha=fecha,
        pagina=pagina,
        por_pagina=por_pagina,
    )


@router.get("/recibos/{id_recibo}", response_model=ReciboSalida)
def ver_recibo(
    id_recibo: int,
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ReciboSalida:
    """Detalle del recibo y de las mensualidades que cubre."""
    assert sesion.junta_id is not None
    return servicio.ver_recibo(db, sesion.junta_id, id_recibo)


@router.get("/recibos/{id_recibo}/archivo")
def descargar_archivo(
    id_recibo: int,
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> Response:
    """Descarga privada del PDF: solo junta activa y permiso (sin URLs públicas)."""
    assert sesion.junta_id is not None
    contenido, nombre = servicio.servir_archivo(db, sesion.junta_id, id_recibo)
    return Response(
        content=contenido,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{nombre}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/recibos/{id_recibo}/archivo", response_model=ArchivoReciboSalida)
def reintentar_archivo(
    id_recibo: int,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ArchivoReciboSalida:
    """Reintento explícito de generación cuando el PDF quedó pendiente."""
    assert sesion.junta_id is not None
    return servicio.regenerar_archivo(db, sesion.junta_id, id_recibo)
