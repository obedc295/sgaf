"""Gestión de usuarios y roles de la junta activa, perfil y contraseña (Fase 14).

Reglas:
- Todo se resuelve contra `sesion.junta_id` (aislamiento por tenant); el
  navegador nunca envía la junta.
- No hay borrado físico: la baja es la membresía `INACTIVA`, para conservar
  auditoría y pertenencia histórica.
- La contraseña temporal se genera en el servidor, se devuelve UNA sola vez
  y jamás se guarda en claro (solo su hash Argon2id).
"""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.core.deps import SesionActual
from app.core.security import hash_password, verify_password
from app.models import Junta, Persona, Rol, Sesion, Usuario, UsuarioJunta
from app.schemas.auth import PerfilSalida
from app.schemas.usuarios import (
    PasswordPropiaEntrada,
    UsuarioCrearEntrada,
    UsuarioEditarEntrada,
    UsuarioJuntaSalida,
)

logger = logging.getLogger("sgaf.usuarios")

_PASSWORD_TEMPORAL_MENSAJE = (
    "Contraseña temporal generada. Entregue este valor al usuario: deberá "
    "cambiarla en su próximo inicio de sesión."
)


def _password_temporal() -> str:
    """16 caracteres opacos con 96 bits de entropía: basta como temporal."""
    return secrets.token_urlsafe(12)


def _membresia(db: Session, junta_id: int, id_usuario: int) -> UsuarioJunta:
    """Membresía del usuario en la junta activa; 404 sin filtrar existencia."""
    membresia = db.get(UsuarioJunta, (junta_id, id_usuario))
    if membresia is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado en esta junta",
        )
    return membresia


def _rol(db: Session, nombre: str) -> Rol:
    rol = db.scalar(select(Rol).where(Rol.nombre == nombre))
    if rol is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No existe el rol '{nombre}'",
        )
    return rol


def _fila_salida(db: Session, membresia: UsuarioJunta) -> UsuarioJuntaSalida:
    usuario = db.get(Usuario, membresia.id_usuario)
    rol = db.get(Rol, membresia.id_rol)
    assert usuario is not None and rol is not None
    nombre_persona: str | None = None
    if membresia.id_persona is not None:
        persona = db.scalar(
            select(Persona.nombre_completo).where(
                Persona.id_persona == membresia.id_persona,
                Persona.junta_id == membresia.junta_id,
            )
        )
        nombre_persona = persona
    return UsuarioJuntaSalida(
        id_usuario=usuario.id_usuario,
        nombre_usuario=usuario.nombre_usuario,
        nombre_persona=nombre_persona,
        rol=rol.nombre,
        estado=membresia.estado,
        activo=usuario.activo,
        debe_cambiar_password=usuario.debe_cambiar_password,
    )


def _cerrar_sesiones(db: Session, id_usuario: int, excepto: int | None = None) -> int:
    """Cierra todas las sesiones abiertas del usuario (Fase 14)."""
    consulta = update(Sesion).where(
        Sesion.id_usuario == id_usuario,
        Sesion.cerrada_en.is_(None),
    )
    if excepto is not None:
        consulta = consulta.where(Sesion.id_sesion != excepto)
    resultado = db.execute(consulta.values(cerrada_en=datetime.now(UTC)))
    return int(getattr(resultado, "rowcount", 0) or 0)


# ------------------------------------------------------------------ consulta


def listar(db: Session, junta_id: int) -> list[UsuarioJuntaSalida]:
    """Miembros de la junta activa con estado de cuenta y de membresía."""
    filas = db.execute(
        select(UsuarioJunta)
        .join(Usuario, Usuario.id_usuario == UsuarioJunta.id_usuario)
        .where(UsuarioJunta.junta_id == junta_id)
        .order_by(Usuario.nombre_usuario)
    ).scalars()
    return [_fila_salida(db, m) for m in filas]


def perfil(db: Session, sesion: SesionActual) -> PerfilSalida:
    """Datos de la propia cuenta (solo lectura)."""
    junta = db.get(Junta, sesion.junta_id) if sesion.junta_id is not None else None
    nombre: str | None = None
    if sesion.junta_id is not None:
        membresia = db.get(UsuarioJunta, (sesion.junta_id, sesion.id_usuario))
        if membresia is not None and membresia.id_persona is not None:
            nombre = db.scalar(
                select(Persona.nombre_completo).where(
                    Persona.id_persona == membresia.id_persona,
                    Persona.junta_id == membresia.junta_id,
                )
            )
    return PerfilSalida(
        id_usuario=sesion.id_usuario,
        nombre_usuario=sesion.nombre_usuario,
        nombre=nombre,
        junta=junta.nombre if junta else None,
        codigo_junta=junta.codigo if junta else None,
        rol=sesion.rol_nombre,
    )


# ------------------------------------------------------------------ escritura


def crear(
    db: Session, sesion: SesionActual, datos: UsuarioCrearEntrada
) -> tuple[UsuarioJuntaSalida, str]:
    """Crea la cuenta global y la membresía en la junta activa (Fase 14)."""
    assert sesion.junta_id is not None
    if db.scalar(select(Usuario).where(Usuario.nombre_usuario == datos.nombre_usuario)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe un usuario con ese nombre",
        )
    rol = _rol(db, datos.rol)
    password = datos.password or _password_temporal()

    usuario = Usuario(
        nombre_usuario=datos.nombre_usuario,
        password_hash=hash_password(password),
        activo=True,
        debe_cambiar_password=True,
    )
    db.add(usuario)
    db.flush()
    membresia = UsuarioJunta(
        junta_id=sesion.junta_id,
        id_usuario=usuario.id_usuario,
        id_rol=rol.id_rol,
        id_persona=None,
        estado="ACTIVA",
        fecha_incorporacion=date.today(),
    )
    db.add(membresia)
    registrar_auditoria(
        db,
        junta_id=sesion.junta_id,
        tabla="usuarios",
        id_registro=usuario.id_usuario,
        accion="CREA_USUARIO",
        id_usuario=sesion.id_usuario,
        datos={"nombre_usuario": usuario.nombre_usuario, "rol": rol.nombre},
    )
    db.commit()
    db.refresh(membresia)
    return _fila_salida(db, membresia), password


def editar(
    db: Session,
    sesion: SesionActual,
    id_usuario: int,
    datos: UsuarioEditarEntrada,
) -> UsuarioJuntaSalida:
    """Cambia el rol o activa/desactiva la membresía (sin borrado físico)."""
    assert sesion.junta_id is not None
    if id_usuario == sesion.id_usuario:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puede modificar su propia membresía desde aquí",
        )
    membresia = _membresia(db, sesion.junta_id, id_usuario)
    cambios: dict[str, object] = {}

    if datos.rol is not None:
        rol = _rol(db, datos.rol)
        if rol.id_rol != membresia.id_rol:
            anterior = db.get(Rol, membresia.id_rol)
            membresia.id_rol = rol.id_rol
            cambios["rol"] = {
                "anterior": anterior.nombre if anterior else None,
                "nueva": rol.nombre,
            }

    if datos.estado is not None and datos.estado != membresia.estado:
        cambios["estado"] = {"anterior": membresia.estado, "nueva": datos.estado}
        membresia.estado = datos.estado

    if cambios:
        registrar_auditoria(
            db,
            junta_id=sesion.junta_id,
            tabla="usuarios_juntas",
            id_registro=id_usuario,
            accion="MODIFICA_USUARIO",
            id_usuario=sesion.id_usuario,
            datos=cambios,
        )
        db.commit()
        db.refresh(membresia)
    return _fila_salida(db, membresia)


def restablecer_password(db: Session, sesion: SesionActual, id_usuario: int) -> str:
    """Genera una contraseña temporal, activa el cambio obligatorio y cierra
    las sesiones abiertas del usuario. Devuelve la temporal (una sola vez)."""
    assert sesion.junta_id is not None
    membresia = _membresia(db, sesion.junta_id, id_usuario)
    usuario = db.get(Usuario, membresia.id_usuario)
    assert usuario is not None

    password = _password_temporal()
    usuario.password_hash = hash_password(password)
    usuario.debe_cambiar_password = True
    usuario.intentos_fallidos = 0
    usuario.bloqueado_hasta = None
    cerradas = _cerrar_sesiones(db, usuario.id_usuario)
    registrar_auditoria(
        db,
        junta_id=sesion.junta_id,
        tabla="usuarios",
        id_registro=usuario.id_usuario,
        accion="RESTABLECE_PASSWORD",
        id_usuario=sesion.id_usuario,
        datos={"sesiones_cerradas": cerradas},
    )
    db.commit()
    logger.info("Contraseña restablecida para usuario id=%s", usuario.id_usuario)
    return password


def cambiar_password_propia(
    db: Session,
    sesion: SesionActual,
    datos: PasswordPropiaEntrada,
) -> dict[str, str]:
    """Cambia la propia contraseña validando la actual y la confirmación."""
    usuario = db.get(Usuario, sesion.id_usuario)
    assert usuario is not None

    if not verify_password(usuario.password_hash, datos.password_actual):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La contraseña actual es incorrecta",
        )
    if datos.password_nueva == datos.password_actual:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La nueva contraseña debe ser diferente a la actual",
        )
    if datos.password_nueva != datos.password_confirmacion:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La confirmación no coincide con la nueva contraseña",
        )

    usuario.password_hash = hash_password(datos.password_nueva)
    usuario.debe_cambiar_password = False
    usuario.intentos_fallidos = 0
    usuario.bloqueado_hasta = None
    # Las demás sesiones del usuario quedan invalidadas; la actual sigue
    # viva para no cerrar la pantalla desde la que se hizo el cambio.
    cerradas = _cerrar_sesiones(db, usuario.id_usuario, excepto=sesion.id_sesion)
    if sesion.junta_id is not None:
        registrar_auditoria(
            db,
            junta_id=sesion.junta_id,
            tabla="usuarios",
            id_registro=usuario.id_usuario,
            accion="CAMBIA_PASSWORD",
            id_usuario=sesion.id_usuario,
            datos={"sesiones_cerradas": cerradas},
        )
    db.commit()
    return {"mensaje": "Contraseña actualizada"}
