"""Organización: personas, lugares, tarifas, pegues, titularidades, cortes y tareas.

Todas las tablas llevan `junta_id NOT NULL`. Las FK a entidades de negocio son
compuestas `(junta_id, id)` para impedir referencias entre juntas (D-020).
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Persona(Base):
    __tablename__ = "personas"
    __table_args__ = (
        # Objetivo de FKs compuestas (id_persona, junta_id):
        UniqueConstraint("id_persona", "junta_id", name="uq_personas_id_persona_junta"),
        Index(
            "uq_personas_junta_identidad",
            "junta_id",
            "identidad",
            unique=True,
            postgresql_where=text("identidad IS NOT NULL"),
        ),
    )

    id_persona: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    nombre_completo: Mapped[str] = mapped_column(Text, nullable=False)
    identidad: Mapped[str | None] = mapped_column(Text)
    telefono: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Lugar(Base):
    """Jerarquía recursiva por junta (D-009). Sin prevención de ciclos en BD:

    se valida en dominio y con pruebas, según docs/DATABASE.md."""

    __tablename__ = "lugares"

    id_lugar: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_lugar_padre: Mapped[int | None] = mapped_column(Integer)
    ubicacion: Mapped[str] = mapped_column(Text, nullable=False)
    tipo_lugar: Mapped[str] = mapped_column(Text, nullable=False, default="SECTOR")
    latitud: Mapped[float | None] = mapped_column(Numeric(9, 6))
    longitud: Mapped[float | None] = mapped_column(Numeric(9, 6))

    __table_args__ = (  # noqa: F811 — FK compuesta recursiva
        ForeignKeyConstraint(
            ["id_lugar_padre", "junta_id"],
            ["lugares.id_lugar", "lugares.junta_id"],
            name="fk_lugares_id_lugar_padre_lugares",
            ondelete="RESTRICT",
        ),
        # Objetivo de FKs compuestas (id_lugar, junta_id):
        UniqueConstraint("id_lugar", "junta_id", name="uq_lugares_id_lugar_junta"),
    )


class Tarifa(Base):
    __tablename__ = "tarifas"

    id_tarifa: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    descripcion: Mapped[str] = mapped_column(Text, nullable=False)
    cargo_base: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    valor_x_persona: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    vigente_desde: Mapped[date] = mapped_column(Date, nullable=False)
    activa: Mapped[bool] = mapped_column(nullable=False, default=True)


class Pegue(Base):
    __tablename__ = "pegues"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_lugar", "junta_id"],
            ["lugares.id_lugar", "lugares.junta_id"],
            name="fk_pegues_id_lugar_lugares",
            ondelete="RESTRICT",
        ),
        # Objetivo de FKs compuestas (id_pegue, junta_id):
        UniqueConstraint("id_pegue", "junta_id", name="uq_pegues_id_pegue_junta"),
    )

    id_pegue: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_lugar: Mapped[int | None] = mapped_column(Integer)
    id_estado_pegue: Mapped[int] = mapped_column(
        ForeignKey("estados_pegue.id_estado_pegue", ondelete="RESTRICT"), nullable=False
    )
    # NULL = sin número registrado aún (CU-02 2e; el alta lo exige en la app).
    num_personas: Mapped[int | None] = mapped_column(Integer)
    costo_conexion: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    fecha_instalacion: Mapped[date | None] = mapped_column(Date)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Titularidad(Base):
    __tablename__ = "titularidades"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_titularidades_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["id_persona", "junta_id"],
            ["personas.id_persona", "personas.junta_id"],
            name="fk_titularidades_id_persona_personas",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_titularidades_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        Index(
            "uq_titularidades_vigente",
            "junta_id",
            "id_pegue",
            unique=True,
            postgresql_where=text("fecha_fin IS NULL"),
        ),
    )

    id_titularidad: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_pegue: Mapped[int] = mapped_column(Integer, nullable=False)
    id_persona: Mapped[int] = mapped_column(Integer, nullable=False)
    fecha_inicio: Mapped[date] = mapped_column(Date, nullable=False)
    fecha_fin: Mapped[date | None] = mapped_column(Date)
    motivo: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int | None] = mapped_column(Integer)


class Corte(Base):
    __tablename__ = "cortes"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_cortes_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_cortes_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["reconectado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_cortes_reconectado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        Index(
            "uq_cortes_abierto",
            "junta_id",
            "id_pegue",
            unique=True,
            postgresql_where=text("fecha_reconexion IS NULL"),
        ),
    )

    id_corte: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_pegue: Mapped[int] = mapped_column(Integer, nullable=False)
    fecha_corte: Mapped[date] = mapped_column(Date, nullable=False)
    motivo: Mapped[str | None] = mapped_column(Text)
    fecha_reconexion: Mapped[date | None] = mapped_column(Date)
    reconectado_por: Mapped[int | None] = mapped_column(Integer)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int | None] = mapped_column(Integer)


class TareaConexion(Base):
    __tablename__ = "tareas_conexion"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_tareas_conexion_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_tareas_conexion_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
    )

    id_tarea: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_pegue: Mapped[int] = mapped_column(Integer, nullable=False)
    descripcion: Mapped[str] = mapped_column(Text, nullable=False)
    valor_equivalente: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)
