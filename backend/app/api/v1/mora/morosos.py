"""Rutas de mora: listado de morosos (CU-04 pasos 1–5, RF-13)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso_alguno
from app.schemas.mora import MorosoListadoSalida
from app.services.cobros import mora as servicio

router = APIRouter(prefix="/api/v1", tags=["Mora"])

# Tesorería cobra y fiscalía/presidencia supervisan: basta con uno de los dos
# permisos de lectura (mismo criterio que los recibos, D-046).
LECTURA = require_permiso_alguno("ver_estado_cuenta", "registrar_cobros")


@router.get("/morosos", response_model=MorosoListadoSalida)
def listar_morosos(
    estado: str | None = Query(default=None, max_length=30),
    id_lugar: int | None = Query(default=None, ge=1),
    min_meses_vencidos: int | None = Query(default=None, ge=0, le=600),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> MorosoListadoSalida:
    """Conexiones activas con meses vencidos, monto adeudado y estado."""
    assert sesion.junta_id is not None
    return servicio.listado_morosos(
        db,
        sesion.junta_id,
        estado=estado,
        id_lugar=id_lugar,
        min_meses_vencidos=min_meses_vencidos,
        pagina=pagina,
        por_pagina=por_pagina,
    )
