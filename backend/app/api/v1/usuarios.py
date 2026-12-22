"""Endpoints de gestión de usuarios, roles, perfil y contraseña (Fase 14).

Todas las operaciones de usuarios exigen `gestionar_usuarios` (solo
ADMIN_JUNTA, D-033) y trabajan sobre la junta activa de la sesión; el
navegador nunca envía `junta_id` (D-030). La lógica vive en
`app.services.usuarios`.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, get_sesion, require_permiso
from app.models import Rol
from app.schemas.auth import PerfilSalida
from app.schemas.usuarios import (
    PasswordPropiaEntrada,
    PasswordTemporalSalida,
    RolSalida,
    UsuarioCreadoSalida,
    UsuarioCrearEntrada,
    UsuarioEditarEntrada,
    UsuarioJuntaSalida,
)
from app.services import usuarios as servicio

router = APIRouter(prefix="/api/v1", tags=["Usuarios"])

_RUTA_PASSWORD = (
    "La contraseña temporal se entrega una sola vez. El usuario "
    "deberá cambiarla en su próximo inicio de sesión."
)


@router.get("/roles", response_model=list[RolSalida])
def listar_roles(
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> list[RolSalida]:
    """Catálogo global de roles para el selector del formulario (D-025)."""
    filas = db.execute(select(Rol).order_by(Rol.nombre)).scalars()
    return [RolSalida(nombre=r.nombre, descripcion=r.descripcion) for r in filas]


@router.get("/usuarios", response_model=list[UsuarioJuntaSalida])
def listar_usuarios(
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> list[UsuarioJuntaSalida]:
    """Miembros de la junta activa de la sesión (aislamiento por tenant)."""
    assert sesion.junta_id is not None
    return servicio.listar(db, sesion.junta_id)


@router.post("/usuarios", response_model=UsuarioCreadoSalida, status_code=201)
def crear_usuario(
    datos: UsuarioCrearEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> UsuarioCreadoSalida:
    """Crea la cuenta y la membresía con contraseña temporal y cambio obligatorio."""
    usuario, password = servicio.crear(db, sesion, datos)
    return UsuarioCreadoSalida(usuario=usuario, password_temporal=password, mensaje=_RUTA_PASSWORD)


@router.patch("/usuarios/{id_usuario}", response_model=UsuarioJuntaSalida)
def editar_usuario(
    id_usuario: int,
    datos: UsuarioEditarEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> UsuarioJuntaSalida:
    """Cambia el rol o activa/desactiva la membresía; nunca borra registros."""
    return servicio.editar(db, sesion, id_usuario, datos)


@router.post("/usuarios/{id_usuario}/password", response_model=PasswordTemporalSalida)
def restablecer_password(
    id_usuario: int,
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> PasswordTemporalSalida:
    """Genera una contraseña temporal, activa el cambio obligatorio y cierra sesiones."""
    password = servicio.restablecer_password(db, sesion, id_usuario)
    return PasswordTemporalSalida(password_temporal=password, mensaje=_RUTA_PASSWORD)


@router.get("/perfil", response_model=PerfilSalida)
def ver_perfil(
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> PerfilSalida:
    """Nombre, usuario, junta y rol de la cuenta propia (solo lectura)."""
    return servicio.perfil(db, sesion)


@router.post("/perfil/password")
def cambiar_password_propia(
    datos: PasswordPropiaEntrada,
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Cambia la propia contraseña; cierra las demás sesiones del usuario."""
    return servicio.cambiar_password_propia(db, sesion, datos)
