"""Endpoints de autenticación: login, junta activa, sesión y miembros.

CU-01 del informe. Las rutas solo validan entrada, permisos y sesión; la
lógica de negocio vive en `app.services.auth`.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, get_sesion, require_permiso
from app.schemas.auth import (
    JuntaEntrada,
    JuntaSalida,
    LoginEntrada,
    LoginSalida,
    MiembroSalida,
    SesionSalida,
)
from app.services import auth as servicio

router = APIRouter(prefix="/api/v1", tags=["Autenticación"])


@router.post("/auth/login", response_model=LoginSalida)
def login(
    datos: LoginEntrada,
    request: Request,
    db: Session = Depends(get_db),
) -> LoginSalida:
    """CU-01: abre sesión si el usuario existe, está activo y la contraseña
    coincide con la huella guardada. Mensaje único para cualquier fallo."""
    origen = request.client.host if request.client else "?"
    return servicio.login(db, datos.nombre_usuario, datos.password, origen)


@router.post("/auth/junta", response_model=JuntaSalida)
def elegir_junta(
    datos: JuntaEntrada,
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> JuntaSalida:
    """Activa una junta en la sesión (solo con membresía ACTIVA); la junta
    queda guardada en el servidor (D-030)."""
    return servicio.elegir_junta(db, sesion, datos.junta_id)


@router.post("/auth/logout")
def logout(
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Revoca la sesión actual (D-028): el token deja de servir de inmediato."""
    return servicio.logout(db, sesion)


@router.get("/auth/sesion", response_model=SesionSalida)
def ver_sesion(
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> SesionSalida:
    return servicio.ver_sesion(db, sesion)


@router.get("/miembros", response_model=list[MiembroSalida])
def listar_miembros(
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> list[MiembroSalida]:
    """Miembros de la junta ACTIVA de la sesión (aislamiento por tenant)."""
    assert sesion.junta_id is not None
    return servicio.listar_miembros(db, sesion.junta_id)
