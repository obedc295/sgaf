"""Autenticación y autorización en el servidor (R1, RNF-03, D-030).

La junta activa sale SIEMPRE de la sesión guardada en el servidor; nunca se
confía en un header o parámetro del navegador. El permiso se resuelve desde
el rol de la membresía vigente, no desde el nombre del rol.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import hash_token
from app.models import Junta, Permiso, Rol, RolPermiso, Sesion, Usuario, UsuarioJunta

# Rutas que siguen permitidas cuando el usuario debe cambiar su contraseña
# (Fase 14): rehidratar sesión, elegir junta, cerrar sesión y el propio
# cambio. Cualquier otra responde 403 hasta que la cambie.
RUTAS_CAMBIO_PASSWORD = frozenset(
    {
        "/api/v1/auth/sesion",
        "/api/v1/auth/junta",
        "/api/v1/auth/logout",
        "/api/v1/perfil",
        "/api/v1/perfil/password",
    }
)


@dataclass(frozen=True)
class SesionActual:
    id_sesion: int
    id_usuario: int
    nombre_usuario: str
    junta_id: int | None
    id_rol: int | None
    rol_nombre: str | None
    permisos: frozenset[str]
    expira_en: datetime
    debe_cambiar_password: bool = False


def _sin_sesion() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Autenticación requerida",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_sesion(
    request: Request,
    authorization: str | None = Header(None),
    db: Session = Depends(get_db),
) -> SesionActual:
    """Valida el token opaco y arma el contexto de la junta activa."""
    if not authorization or not authorization.startswith("Bearer "):
        raise _sin_sesion()
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise _sin_sesion()

    sesion = db.scalar(select(Sesion).where(Sesion.token_hash == hash_token(token)))
    ahora = datetime.now(UTC)
    if sesion is None or sesion.cerrada_en is not None or sesion.expira_en <= ahora:
        raise _sin_sesion()

    usuario = db.get(Usuario, sesion.id_usuario)
    if usuario is None or not usuario.activo:
        raise _sin_sesion()

    if usuario.debe_cambiar_password and request.url.path not in RUTAS_CAMBIO_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Debe cambiar su contraseña para continuar",
        )

    junta_id: int | None = None
    id_rol: int | None = None
    rol_nombre: str | None = None
    permisos: frozenset[str] = frozenset()

    if sesion.junta_activa_id is not None:
        membresia = db.get(UsuarioJunta, (sesion.junta_activa_id, sesion.id_usuario))
        junta = db.get(Junta, sesion.junta_activa_id)
        if (
            membresia is not None
            and membresia.estado == "ACTIVA"
            and junta is not None
            and junta.estado == "ACTIVA"
        ):
            junta_id = junta.id_junta
            id_rol = membresia.id_rol
            rol = db.get(Rol, id_rol)
            rol_nombre = rol.nombre if rol else None
            filas = db.execute(
                select(Permiso.codigo)
                .join(RolPermiso, RolPermiso.id_permiso == Permiso.id_permiso)
                .where(RolPermiso.id_rol == id_rol)
            ).all()
            permisos = frozenset(f[0] for f in filas)
        # Si la membresía o la junta dejaron activas, la junta queda vacía
        # en esta petición (revocación efectiva sin romper el resto de rutas).

    return SesionActual(
        id_sesion=sesion.id_sesion,
        id_usuario=sesion.id_usuario,
        nombre_usuario=usuario.nombre_usuario,
        junta_id=junta_id,
        id_rol=id_rol,
        rol_nombre=rol_nombre,
        permisos=permisos,
        expira_en=sesion.expira_en,
        debe_cambiar_password=usuario.debe_cambiar_password,
    )


def verificar_permiso(sesion: SesionActual, codigo: str) -> None:
    if sesion.junta_id is None or sesion.id_rol is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seleccione una junta activa para continuar",
        )
    if codigo not in sesion.permisos:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tiene permiso para esta operación",
        )


def verificar_permiso_alguno(sesion: SesionActual, *codigos: str) -> None:
    """Basta con tener uno de los permisos (p. ej. leer recibos)."""
    if sesion.junta_id is None or sesion.id_rol is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Seleccione una junta activa para continuar",
        )
    if not any(codigo in sesion.permisos for codigo in codigos):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tiene permiso para esta operación",
        )


def require_permiso(codigo: str) -> Callable[..., SesionActual]:
    """Dependencia: sesión válida + junta activa + permiso concedido."""

    def dependencia(
        sesion: SesionActual = Depends(get_sesion),
    ) -> SesionActual:
        verificar_permiso(sesion, codigo)
        return sesion

    return dependencia


def require_permiso_alguno(*codigos: str) -> Callable[..., SesionActual]:
    """Dependencia: sesión válida + junta activa + al menos un permiso."""

    def dependencia(
        sesion: SesionActual = Depends(get_sesion),
    ) -> SesionActual:
        verificar_permiso_alguno(sesion, *codigos)
        return sesion

    return dependencia
