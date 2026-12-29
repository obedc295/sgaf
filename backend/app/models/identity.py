"""Identidad y multi-tenancy: juntas, usuarios, membresías, roles y permisos.

Fuente: D-003 (multi-junta), D-024 (rol y persona por membresía) y
docs/DATABASE.md (modelo implementado Fase 03).
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Junta(Base):
    __tablename__ = "juntas"
    __table_args__ = (
        CheckConstraint(
            "contabilidad_inicio_mes IS NULL OR "
            "(contabilidad_inicio_mes >= 1 AND contabilidad_inicio_mes <= 12)",
            name="ck_juntas_contabilidad_inicio_mes_rango",
        ),
        CheckConstraint(
            "(contabilidad_inicio_anio IS NULL) = (contabilidad_inicio_mes IS NULL)",
            name="ck_juntas_contabilidad_inicio_par",
        ),
    )

    id_junta: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(Text, nullable=False)
    codigo: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    telefono: Mapped[str | None] = mapped_column(Text)
    direccion: Mapped[str | None] = mapped_column(Text)
    estado: Mapped[str] = mapped_column(Text, nullable=False, default="ACTIVA")
    contabilidad_inicio_anio: Mapped[int | None] = mapped_column(Integer)
    contabilidad_inicio_mes: Mapped[int | None] = mapped_column(Integer)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Usuario(Base):
    """Cuenta global de autenticación (sin junta propia)."""

    __tablename__ = "usuarios"

    id_usuario: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre_usuario: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Obliga a cambiar la contraseña en el próximo login (alta o reset).
    debe_cambiar_password: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    # Límite de intentos fallidos de login (5 fallos → 15 min de bloqueo).
    intentos_fallidos: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    bloqueado_hasta: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Rol(Base):
    """Catálogo global de roles (D-025)."""

    __tablename__ = "roles"

    id_rol: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    descripcion: Mapped[str | None] = mapped_column(Text)


class Permiso(Base):
    """Catálogo global de permisos granulares."""

    __tablename__ = "permisos"

    id_permiso: Mapped[int] = mapped_column(Integer, primary_key=True)
    codigo: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    descripcion: Mapped[str | None] = mapped_column(Text)


class RolPermiso(Base):
    __tablename__ = "roles_permisos"

    id_rol: Mapped[int] = mapped_column(
        ForeignKey("roles.id_rol", ondelete="RESTRICT"), primary_key=True
    )
    id_permiso: Mapped[int] = mapped_column(
        ForeignKey("permisos.id_permiso", ondelete="RESTRICT"), primary_key=True
    )


class UsuarioJunta(Base):
    """Membresía: pertenencia de una cuenta a una junta con rol asignado."""

    __tablename__ = "usuarios_juntas"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_persona", "junta_id"],
            ["personas.id_persona", "personas.junta_id"],
            name="fk_usuarios_juntas_id_persona_personas",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("junta_id", "id_persona", name="uq_usuarios_juntas_junta_id_persona"),
        # Objetivo de FKs compuestas (id_usuario, junta_id) desde tablas de negocio:
        UniqueConstraint("id_usuario", "junta_id", name="uq_usuarios_juntas_id_usuario_junta"),
    )

    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), primary_key=True
    )
    id_usuario: Mapped[int] = mapped_column(
        ForeignKey("usuarios.id_usuario", ondelete="RESTRICT"), primary_key=True
    )
    id_rol: Mapped[int] = mapped_column(
        ForeignKey("roles.id_rol", ondelete="RESTRICT"), nullable=False
    )
    id_persona: Mapped[int | None] = mapped_column(Integer)
    estado: Mapped[str] = mapped_column(Text, nullable=False, default="ACTIVA")
    fecha_incorporacion: Mapped[date] = mapped_column(Date, nullable=False)


class Sesion(Base):
    """Sesión de autenticación server-side (D-028).

    El token opaco nunca se guarda: solo su hash SHA-256. La junta activa se
    resuelve aquí, en el servidor (D-030), nunca desde el navegador.
    """

    __tablename__ = "sesiones"
    __table_args__ = (
        Index("uq_sesiones_token_hash", "token_hash", unique=True),
        Index("ix_sesiones_id_usuario", "id_usuario"),
    )

    id_sesion: Mapped[int] = mapped_column(Integer, primary_key=True)
    id_usuario: Mapped[int] = mapped_column(
        ForeignKey("usuarios.id_usuario", ondelete="RESTRICT"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(Text, nullable=False)
    junta_activa_id: Mapped[int | None] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT")
    )
    creada_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expira_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    cerrada_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
