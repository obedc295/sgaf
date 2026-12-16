"""Endpoints de autenticación: login, junta activa, sesión y miembros.

CU-01 del informe: usuario y contraseña → sesión con el rol de la junta
seleccionada. El error de credenciales es genérico (no enumera usuarios).
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.core.db import get_db
from app.core.deps import SesionActual, get_sesion, require_permiso
from app.core.rate_limit import limitador
from app.core.security import (
    DURACION_SESION_HORAS,
    hash_token,
    nuevo_token,
    verificar_password_fantasma,
    verify_password,
)
from app.models import Junta, Persona, Rol, Sesion, Usuario, UsuarioJunta
from app.schemas.auth import (
    JuntaEntrada,
    JuntaSalida,
    LoginEntrada,
    LoginSalida,
    MembresiaSalida,
    MiembroSalida,
    SesionSalida,
    UsuarioSalida,
)

logger = logging.getLogger("sgaf.auth")

router = APIRouter(prefix="/api")

_ERROR_CREDENCIALES = "Usuario o contraseña incorrectos"


def _membresias(db: Session, id_usuario: int) -> list[MembresiaSalida]:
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


def _contexto_junta(db: Session, sesion: SesionActual) -> JuntaSalida | None:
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


@router.post("/auth/login", response_model=LoginSalida)
def login(
    datos: LoginEntrada,
    request: Request,
    db: Session = Depends(get_db),
) -> LoginSalida:
    """CU-01: abre sesión si el usuario existe, está activo y la contraseña
    coincide con la huella guardada. Mensaje único para cualquier fallo."""
    nombre = datos.nombre_usuario.strip()
    clave = nombre.lower()

    if limitador.bloqueado(clave):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiados intentos. Intente más tarde.",
        )

    usuario = db.scalar(select(Usuario).where(Usuario.nombre_usuario == nombre))
    if usuario is None:
        verificar_password_fantasma(datos.password)
        valido = False
    else:
        valido = verify_password(usuario.password_hash, datos.password)

    if usuario is None or not valido or not usuario.activo:
        limitador.registrar_fallo(clave)
        origen = request.client.host if request.client else "?"
        logger.warning("Login fallido para %r desde %s", clave, origen)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_ERROR_CREDENCIALES)

    limitador.reiniciar(clave)

    token = nuevo_token()
    ahora = datetime.now(UTC)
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
        membresias=_membresias(db, usuario.id_usuario),
    )


@router.post("/auth/junta", response_model=JuntaSalida)
def elegir_junta(
    datos: JuntaEntrada,
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> JuntaSalida:
    """Activa una junta en la sesión; solo si hay membresía ACTIVA en una
    junta ACTIVA. La junta queda guardada en el servidor (D-030)."""
    membresia = db.get(UsuarioJunta, (datos.junta_id, sesion.id_usuario))
    junta = db.get(Junta, datos.junta_id)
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

    return _contexto_nuevo(db, junta.id_junta, membresia.id_rol)


@router.post("/auth/logout")
def logout(
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> dict[str, str]:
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


@router.get("/auth/sesion", response_model=SesionSalida)
def ver_sesion(
    sesion: SesionActual = Depends(get_sesion),
    db: Session = Depends(get_db),
) -> SesionSalida:
    return SesionSalida(
        usuario=UsuarioSalida(id_usuario=sesion.id_usuario, nombre_usuario=sesion.nombre_usuario),
        junta=_contexto_junta(db, sesion),
        expira_en=sesion.expira_en,
    )


@router.get("/miembros", response_model=list[MiembroSalida])
def listar_miembros(
    sesion: SesionActual = Depends(require_permiso("gestionar_usuarios")),
    db: Session = Depends(get_db),
) -> list[MiembroSalida]:
    """Miembros de la junta ACTIVA de la sesión (aislamiento por tenant)."""
    assert sesion.junta_id is not None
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
        .where(UsuarioJunta.junta_id == sesion.junta_id)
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


def _contexto_nuevo(db: Session, junta_id: int, id_rol: int) -> JuntaSalida:
    """Construye la respuesta con los permisos reales del rol elegido."""
    from app.models import Permiso, RolPermiso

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
