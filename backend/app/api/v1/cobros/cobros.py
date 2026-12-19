"""Rutas de cobro (CU-03 flujo básico, 2b y 2c)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.cobros import (
    CobroConexionSalida,
    CobroEntrada,
    CobroPreviewSalida,
    CobroResultadoSalida,
    PagoConexionEntrada,
    TareaEntrada,
)
from app.schemas.conexiones import ConexionDetalleSalida
from app.services.cobros import cobros as servicio

router = APIRouter(prefix="/api/v1", tags=["Cobros"])

PERMISO = "registrar_cobros"


@router.get("/cobros/pendientes", response_model=CobroConexionSalida)
def pendientes(
    id_pegue: int = Query(..., ge=1),
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> CobroConexionSalida:
    """Meses pendientes, saldo y tarifa de una conexión para cobrar."""
    assert sesion.junta_id is not None
    return servicio.vista_cobro(db, sesion.junta_id, id_pegue)


@router.post("/cobros/preview", response_model=CobroPreviewSalida)
def previsualizar_cobro(
    datos: CobroEntrada,
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> CobroPreviewSalida:
    """Total exacto que cobrará el servidor (sin registrar el pago)."""
    assert sesion.junta_id is not None
    return servicio.preview_cobro(db, sesion.junta_id, datos)


@router.post("/cobros", status_code=status.HTTP_201_CREATED, response_model=CobroResultadoSalida)
def cobrar(
    datos: CobroEntrada,
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> CobroResultadoSalida:
    """Registra el pago de meses completos y emite el recibo (S1)."""
    assert sesion.junta_id is not None
    return servicio.cobrar(db, sesion.junta_id, sesion.id_usuario, datos)


@router.post(
    "/cobros/conexion",
    status_code=status.HTTP_201_CREATED,
    response_model=CobroResultadoSalida,
)
def cobrar_conexion(
    datos: PagoConexionEntrada,
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> CobroResultadoSalida:
    """CU-03 2b: cobro en efectivo de conexión o reconexión."""
    assert sesion.junta_id is not None
    return servicio.cobrar_conexion(db, sesion.junta_id, sesion.id_usuario, datos)


@router.post(
    "/conexiones/{id_pegue}/tareas",
    status_code=status.HTTP_201_CREATED,
    response_model=ConexionDetalleSalida,
)
def registrar_tarea(
    id_pegue: int,
    datos: TareaEntrada,
    sesion: SesionActual = Depends(require_permiso(PERMISO)),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """CU-03 2c: pago en especie; reduce el saldo sin generar recibo."""
    assert sesion.junta_id is not None
    return servicio.registrar_tarea(db, sesion.junta_id, sesion.id_usuario, id_pegue, datos)
