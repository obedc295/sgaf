"""Esquemas de gestión de usuarios, roles y contraseña propia (Fase 14)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class RolSalida(BaseModel):
    """Entrada del catálogo global de roles (D-025)."""

    nombre: str
    descripcion: str | None = None


class UsuarioJuntaSalida(BaseModel):
    """Miembro de la junta activa con estado de cuenta y de membresía."""

    id_usuario: int
    nombre_usuario: str
    nombre_persona: str | None = None
    rol: str
    # Estado de la membresía en ESTA junta (ACTIVA / INACTIVA).
    estado: str
    # Estado de la cuenta global (no cambia con la baja en una junta).
    activo: bool
    debe_cambiar_password: bool


class UsuarioCrearEntrada(BaseModel):
    nombre_usuario: str = Field(min_length=3, max_length=100, pattern=r"^[A-Za-z0-9._-]+$")
    # Opcional: si se omite, el backend genera una contraseña temporal.
    password: str | None = Field(default=None, min_length=8, max_length=200)
    rol: str = Field(min_length=1, max_length=50)


class UsuarioEditarEntrada(BaseModel):
    # Cualquiera de los dos puede venir; el que no viene no se modifica.
    rol: str | None = Field(default=None, min_length=1, max_length=50)
    estado: str | None = Field(default=None, pattern="^(ACTIVA|INACTIVA)$")


class PasswordTemporalSalida(BaseModel):
    """Contraseña temporal devuelta UNA sola vez (nunca se guarda en claro)."""

    password_temporal: str
    mensaje: str


class UsuarioCreadoSalida(BaseModel):
    usuario: UsuarioJuntaSalida
    password_temporal: str
    mensaje: str


class PasswordPropiaEntrada(BaseModel):
    password_actual: str = Field(min_length=1, max_length=200)
    password_nueva: str = Field(min_length=8, max_length=200)
    password_confirmacion: str = Field(min_length=1, max_length=200)
