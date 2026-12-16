"""Egresos y sus comprobantes de respaldo (RF-09, RNF-04)."""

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


class ComprobanteEgreso(Base):
    __tablename__ = "comprobantes_egreso"
    __table_args__ = (
        # Objetivo de FKs compuestas (id_comprobante, junta_id):
        UniqueConstraint("id_comprobante", "junta_id", name="uq_comprobantes_egreso_id_junta"),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_comprobantes_egreso_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
    )

    id_comprobante: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_tipo_comprobante: Mapped[int] = mapped_column(
        ForeignKey("tipos_comprobante.id_tipo_comprobante", ondelete="RESTRICT"), nullable=False
    )
    numero_documento: Mapped[str | None] = mapped_column(Text)
    proveedor: Mapped[str | None] = mapped_column(Text)
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    archivo_url: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)


class Egreso(Base):
    __tablename__ = "egresos"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_comprobante", "junta_id"],
            ["comprobantes_egreso.id_comprobante", "comprobantes_egreso.junta_id"],
            name="fk_egresos_id_comprobante_comprobantes_egreso",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_egresos_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["autorizado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_egresos_autorizado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["anulado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_egresos_anulado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        CheckConstraint("monto > 0", name="monto_positivo"),
    )

    id_egreso: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_concepto: Mapped[int] = mapped_column(
        ForeignKey("conceptos.id_concepto", ondelete="RESTRICT"), nullable=False
    )
    id_comprobante: Mapped[int] = mapped_column(Integer, nullable=False)
    monto: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    descripcion: Mapped[str] = mapped_column(Text, nullable=False)
    beneficiario: Mapped[str | None] = mapped_column(Text)
    autorizado_por: Mapped[int] = mapped_column(Integer, nullable=False)
    anulado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    anulado_por: Mapped[int | None] = mapped_column(Integer)
    motivo_anulacion: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)
