"""Finanzas: cierres, conciliaciones, configuración y correlativos por junta."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    Numeric,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class CierreMensual(Base):
    __tablename__ = "cierres_mensuales"
    __table_args__ = (
        ForeignKeyConstraint(
            ["cerrado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_cierres_mensuales_cerrado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("junta_id", "anio", "mes", name="uq_cierres_mensuales_periodo"),
        CheckConstraint("mes >= 1 AND mes <= 12", name="mes_rango"),
    )

    id_cierre: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    anio: Mapped[int] = mapped_column(Integer, nullable=False)
    mes: Mapped[int] = mapped_column(Integer, nullable=False)
    saldo_inicial: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    saldo_final: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    notas_aclaratorias: Mapped[str | None] = mapped_column(Text)
    cerrado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cerrado_por: Mapped[int | None] = mapped_column(Integer)


class Conciliacion(Base):
    __tablename__ = "conciliaciones"
    __table_args__ = (
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_conciliaciones_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
    )

    id_conciliacion: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    fecha_desde: Mapped[date] = mapped_column(Date, nullable=False)
    fecha_hasta: Mapped[date] = mapped_column(Date, nullable=False)
    total_sistema: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_talonarios: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    observaciones: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)


class Configuracion(Base):
    """Parámetros por junta. PK compuesta (junta_id, clave)."""

    __tablename__ = "configuracion"

    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), primary_key=True
    )
    clave: Mapped[str] = mapped_column(Text, primary_key=True)
    valor: Mapped[str] = mapped_column(Text, nullable=False)
    descripcion: Mapped[str | None] = mapped_column(Text)


class Correlativo(Base):
    """Contador de numeración por junta y serie. PK compuesta (junta_id, serie)."""

    __tablename__ = "correlativos"

    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), primary_key=True
    )
    serie: Mapped[str] = mapped_column(Text, primary_key=True)
    ultimo_numero: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
