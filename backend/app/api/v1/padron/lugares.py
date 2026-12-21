"""Rutas de lugares y catálogo de estados de conexión (CU-02, D-009)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.lugares import LugarEntrada, LugarSalida
from app.services.padron import lugares as servicio

router = APIRouter(prefix="/api/v1", tags=["Padrón"])


@router.get("/lugares")
def listar_lugares(
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> list[LugarSalida]:
    """Lugares de la junta activa; el cliente arma la jerarquía (D-009)."""
    assert sesion.junta_id is not None
    return servicio.listar_lugares(db, sesion.junta_id)


@router.post("/lugares", status_code=status.HTTP_201_CREATED)
def crear_lugar(
    entrada: LugarEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_datos_maestros")),
    db: Session = Depends(get_db),
) -> LugarSalida:
    """Registra un lugar (CU-02 5a): alta de hoja en la jerarquía propia."""
    assert sesion.junta_id is not None
    return servicio.crear_lugar(db, sesion.junta_id, sesion.id_usuario, entrada)


@router.get("/estados-conexion")
def listar_estados_conexion(
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Catálogo global `estados_pegue` (ACTIVO/INACTIVO)."""
    return servicio.listar_estados_conexion(db)
