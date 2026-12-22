"""Lógica de autenticación: login, junta activa, sesión y miembros (CU-01).

El error de credenciales es genérico (no enumera usuarios) y el límite de
intentos vive en `core/rate_limit` (D-030). Los errores se reportan con
`HTTPException` para que los routers queden delgados.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.core.deps import SesionActual
from app.core.rate_limit import limitador
from app.core.security import (
    DURACION_SESION_HORAS,
    hash_token,
    nuevo_token,
    verificar_password_fantasma,
    verify_password,
)
from app.models import Junta, Permiso, Persona, Rol, RolPermiso, Sesion, Usuario, UsuarioJunta
from app.schemas.auth import (
    JuntaSalida,
    LoginSalida,
    MembresiaSalida,
    MiembroSalida,
    SesionSalida,
    UsuarioSalida,
)

logger = logging.getLogger("sgaf.auth")

_ERROR_CREDENCIALES = "Usuario o contraseña incorrectos"
_ERROR_BLOQUEO = "Demasiados intentos. Intente más tarde."

# Límite de fuerza bruta persistido en BD (Fase 14): 5 fallos seguidos →
# 15 minutos de bloqueo. El limitador en memoria queda solo para usuarios
# inexistentes, donde no hay fila que acumular.
MAX_INTENTOS = 5
MINUTOS_BLOQUEO = 15


def membresias(db: Session, id_usuario: int) -> list[MembresiaSalida]:
    """Membresías ACTIVA de usuario en juntas ACTIVAS."""
    filas = db.execute(
        select(Junta.id_junta, Junta.codigo, Junta.nombre, Rol.nombre, UsuarioJunta.estado)
        .select_from(UsuarioJunta)
        .join(Junta, Junta.id_junta == UsuarioJunta.junta_id)
        .join(Rol, Rol.id_rol == UsuarioJunta.id_rol)
        .where(
            UsuarioJunta.id_usuario == id_usuario,
            UsuarioJunta.estado == "ACTIVA",
            Junta.estado == "ACTIVA",
        )
        .order_by(Junta.nombre)
    ).all()
    return [
        MembresiaSalida(junta_id=f[0], codigo=f[1], nombre=f[2], rol=f[3], estado=f[4])
        for f in filas
    ]


def _registrar_fallo(db: Session, usuario: Usuario) -> None:
    """Suma un intento fallido y bloquea 15 min al llegar a 5 (Fase 14)."""
    usuario.intentos_fallidos = (usuario.intentos_fallidos or 0) + 1
    if usuario.intentos_fallidos >= MAX_INTENTOS:
        usuario.bloqueado_hasta = datetime.now(UTC) + timedelta(minutes=MINUTOS_BLOQUEO)
    db.commit()


def login(db: Session, nombre_usuario: str, password: str, origen: str) -> LoginSalida:
    """CU-01: abre sesión si el usuario existe, está activo y la contraseña
    coincide con la huella guardada. Mensaje único para cualquier fallo."""
    nombre = nombre_usuario.strip()
    clave = nombre.lower()

    usuario = db.scalar(select(Usuario).where(Usuario.nombre_usuario == nombre))

    if usuario is None:
        # Sin fila en BD que acumule fallos: límite en memoria (anti-
        # enumeración en un solo proceso) + hash fantasma para igualar tiempos.
        if limitador.bloqueado(clave):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=_ERROR_BLOQUEO
            )
        verificar_password_fantasma(password)
        limitador.registrar_fallo(clave)
        logger.warning("Login fallido para %r desde %s", clave, origen)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_ERROR_CREDENCIALES)

    ahora = datetime.now(UTC)
    if usuario.bloqueado_hasta is not None and usuario.bloqueado_hasta > ahora:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=_ERROR_BLOQUEO)

    valido = verify_password(usuario.password_hash, password)
    if not valido or not usuario.activo:
        _registrar_fallo(db, usuario)
        logger.warning("Login fallido para %r desde %s", clave, origen)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_ERROR_CREDENCIALES)

    if usuario.intentos_fallidos or usuario.bloqueado_hasta is not None:
        usuario.intentos_fallidos = 0
        usuario.bloqueado_hasta = None
        db.commit()

    token = nuevo_token()
    sesion = Sesion(
        id_usuario=usuario.id_usuario,
        token_hash=hash_token(token),
        expira_en=ahora + timedelta(hours=DURACION_SESION_HORAS),
    )
    db.add(sesion)
    db.commit()
    db.refresh(sesion)

    return LoginSalida(
        token=token,
        expira_en=sesion.expira_en,
        usuario=UsuarioSalida(id_usuario=usuario.id_usuario, nombre_usuario=usuario.nombre_usuario),
        membresias=membresias(db, usuario.id_usuario),
        debe_cambiar_password=usuario.debe_cambiar_password,
    )


def contexto_nuevo(db: Session, junta_id: int, id_rol: int) -> JuntaSalida:
    """Construye la respuesta con los permisos reales del rol elegido."""
    filas = db.execute(
        select(Permiso.codigo)
        .join(RolPermiso, RolPermiso.id_permiso == Permiso.id_permiso)
        .where(RolPermiso.id_rol == id_rol)
    ).all()
    permisos = frozenset(f[0] for f in filas)
    rol = db.get(Rol, id_rol)
    junta = db.get(Junta, junta_id)
    assert junta is not None and rol is not None
    return JuntaSalida(
        junta_id=junta.id_junta,
        codigo=junta.codigo,
        nombre=junta.nombre,
        rol=rol.nombre,
        permisos=sorted(permisos),
    )


def elegir_junta(db: Session, sesion: SesionActual, junta_id: int) -> JuntaSalida:
    """Activa una junta en la sesión; solo con membresía ACTIVA en junta
    ACTIVA. La junta queda guardada en el servidor (D-030)."""
    membresia = db.get(UsuarioJunta, (junta_id, sesion.id_usuario))
    junta = db.get(Junta, junta_id)
    if (
        membresia is None
        or membresia.estado != "ACTIVA"
        or junta is None
        or junta.estado != "ACTIVA"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No pertenece a esa junta o la junta no está activa",
        )

    fila = db.get(Sesion, sesion.id_sesion)
    assert fila is not None
    anterior = fila.junta_activa_id
    fila.junta_activa_id = junta.id_junta
    registrar_auditoria(
        db,
        junta_id=junta.id_junta,
        tabla="sesiones",
        id_registro=fila.id_sesion,
        accion="JUNTA_ACTIVADA",
        id_usuario=sesion.id_usuario,
        datos={"anterior": anterior, "nueva": junta.id_junta},
    )
    db.commit()

    return contexto_nuevo(db, junta.id_junta, membresia.id_rol)


def logout(db: Session, sesion: SesionActual) -> dict[str, str]:
    """Revoca la sesión actual (D-028): el token deja de servir de inmediato."""
    fila = db.get(Sesion, sesion.id_sesion)
    assert fila is not None
    if fila.cerrada_en is None:
        fila.cerrada_en = datetime.now(UTC)
        if fila.junta_activa_id is not None:
            registrar_auditoria(
                db,
                junta_id=fila.junta_activa_id,
                tabla="sesiones",
                id_registro=fila.id_sesion,
                accion="SESION_CERRADA",
                id_usuario=sesion.id_usuario,
            )
        db.commit()
    return {"mensaje": "Sesión cerrada"}


def contexto_junta(db: Session, sesion: SesionActual) -> JuntaSalida | None:
    if sesion.junta_id is None or sesion.id_rol is None:
        return None
    junta = db.get(Junta, sesion.junta_id)
    assert junta is not None  # get_sesion ya la validó activa
    return JuntaSalida(
        junta_id=junta.id_junta,
        codigo=junta.codigo,
        nombre=junta.nombre,
        rol=sesion.rol_nombre or "",
        permisos=sorted(sesion.permisos),
    )


def ver_sesion(db: Session, sesion: SesionActual) -> SesionSalida:
    return SesionSalida(
        usuario=UsuarioSalida(id_usuario=sesion.id_usuario, nombre_usuario=sesion.nombre_usuario),
        junta=contexto_junta(db, sesion),
        expira_en=sesion.expira_en,
        debe_cambiar_password=sesion.debe_cambiar_password,
    )


def listar_miembros(db: Session, junta_id: int) -> list[MiembroSalida]:
    """Miembros de la junta ACTIVA de la sesión (aislamiento por tenant)."""
    filas = db.execute(
        select(
            Usuario.id_usuario,
            Usuario.nombre_usuario,
            Rol.nombre,
            UsuarioJunta.estado,
            Persona.nombre_completo,
        )
        .select_from(UsuarioJunta)
        .join(Usuario, Usuario.id_usuario == UsuarioJunta.id_usuario)
        .join(Rol, Rol.id_rol == UsuarioJunta.id_rol)
        .outerjoin(
            Persona,
            and_(
                Persona.id_persona == UsuarioJunta.id_persona,
                Persona.junta_id == UsuarioJunta.junta_id,
            ),
        )
        .where(UsuarioJunta.junta_id == junta_id)
        .order_by(Usuario.nombre_usuario)
    ).all()
    return [
        MiembroSalida(
            id_usuario=f[0],
            nombre_usuario=f[1],
            rol=f[2],
            estado=f[3],
            nombre_persona=f[4],
        )
        for f in filas
    ]
