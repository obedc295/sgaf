"""Rutas de ingresos: anulación controlada (CU-03 2d, RF-14).

Nunca borra el movimiento: anula con usuario, fecha y motivo (D-047).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.cobros import AnulacionEntrada, AnulacionSalida
from app.services.cobros import ingresos as servicio

router = APIRouter(prefix="/api/v1", tags=["Cobros"])


@router.post(
    "/ingresos/{id_ingreso}/anular",
    status_code=status.HTTP_200_OK,
    response_model=AnulacionSalida,
)
def anular_ingreso(
    id_ingreso: int,
    datos: AnulacionEntrada,
    sesion: SesionActual = Depends(require_permiso("anular_ingresos")),
    db: Session = Depends(get_db),
) -> AnulacionSalida:
    """CU-03 2d: anula el ingreso y devuelve las mensualidades a pendientes."""
    assert sesion.junta_id is not None
    return servicio.anular_ingreso(db, sesion.junta_id, sesion.id_usuario, id_ingreso, datos.motivo)
