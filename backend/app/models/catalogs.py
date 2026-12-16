"""Catálogos globales de operación (D-025): estados, tipos y conceptos."""

from __future__ import annotations

from sqlalchemy import Boolean, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class EstadoPegue(Base):
    __tablename__ = "estados_pegue"

    id_estado_pegue: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    descripcion: Mapped[str | None] = mapped_column(Text)


class TipoComprobante(Base):
    __tablename__ = "tipos_comprobante"

    id_tipo_comprobante: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(Text, nullable=False, unique=True)


class TipoDocumento(Base):
    __tablename__ = "tipos_documento"

    id_tipo_documento: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(Text, nullable=False, unique=True)


class Concepto(Base):
    __tablename__ = "conceptos"

    id_concepto: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    es_ingreso: Mapped[bool] = mapped_column(Boolean, nullable=False)
    requiere_pegue: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    activo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
