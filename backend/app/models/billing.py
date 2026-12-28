"""Recaudación: ingresos, recibos y mensualidades (RF-05, RF-06, RF-07).

Reglas: dinero en numeric, sin pagos parciales (la mensualidad se cubre
entera), anulación con motivo en lugar de borrado, correlativo por junta.
"""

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
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Ingreso(Base):
    __tablename__ = "ingresos"
    __table_args__ = (
        # Objetivo de FKs compuestas (id_ingreso, junta_id):
        UniqueConstraint("id_ingreso", "junta_id", name="uq_ingresos_id_ingreso_junta"),
        ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_ingresos_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_ingresos_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["anulado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_ingresos_anulado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        CheckConstraint("monto > 0", name="monto_positivo"),
    )

    id_ingreso: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_concepto: Mapped[int] = mapped_column(
        ForeignKey("conceptos.id_concepto", ondelete="RESTRICT"), nullable=False
    )
    id_pegue: Mapped[int | None] = mapped_column(Integer)
    nombre_pagador: Mapped[str] = mapped_column(Text, nullable=False)
    monto: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    fecha: Mapped[date] = mapped_column(Date, nullable=False)
    descripcion: Mapped[str | None] = mapped_column(Text)
    anulado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    anulado_por: Mapped[int | None] = mapped_column(Integer)
    motivo_anulacion: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)


class Recibo(Base):
    __tablename__ = "recibos"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_ingreso", "junta_id"],
            ["ingresos.id_ingreso", "ingresos.junta_id"],
            name="fk_recibos_id_ingreso_ingresos",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_recibos_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("junta_id", "id_ingreso", name="uq_recibos_junta_id_ingreso"),
        UniqueConstraint("junta_id", "numero", name="uq_recibos_junta_numero"),
    )

    id_recibo: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_ingreso: Mapped[int] = mapped_column(Integer, nullable=False)
    numero: Mapped[int] = mapped_column(Integer, nullable=False)
    fecha_emision: Mapped[date] = mapped_column(Date, nullable=False)
    # Código anti-falsificación del recibo (D-086): token aleatorio que apunta
    # al QR de verificación pública. Nullable solo para los recibos anteriores
    # a la columna (no se rellenan en la migración).
    codigo_verificacion: Mapped[str | None] = mapped_column(String(32), unique=True)
    archivo_url: Mapped[str | None] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)


class Mensualidad(Base):
    __tablename__ = "mensualidades"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_mensualidades_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["id_ingreso", "junta_id"],
            ["ingresos.id_ingreso", "ingresos.junta_id"],
            name="fk_mensualidades_id_ingreso_ingresos",
            ondelete="RESTRICT",
        ),
        UniqueConstraint("junta_id", "id_pegue", "anio", "mes", name="uq_mensualidades_periodo"),
        CheckConstraint("mes >= 1 AND mes <= 12", name="mes_rango"),
        CheckConstraint("monto >= 0", name="monto_no_negativo"),
    )

    id_mensualidad: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_pegue: Mapped[int] = mapped_column(Integer, nullable=False)
    anio: Mapped[int] = mapped_column(Integer, nullable=False)
    mes: Mapped[int] = mapped_column(Integer, nullable=False)
    monto: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    id_ingreso: Mapped[int | None] = mapped_column(Integer)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class RegularizacionHistorica(Base):
    """Regularización histórica de mensualidades sin movimiento de caja.

    Permite marcar meses atrasados como cubiertos cuando el abonado presenta
    recibo(s) físico(s) de una administración anterior, sin alterar
    `fecha_instalacion` ni generar ingresos en caja ni en el Control mensual.
    """

    __tablename__ = "regularizaciones_historicas"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_regularizaciones_historicas_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_regularizaciones_historicas_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["anulado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_regularizaciones_historicas_anulado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        CheckConstraint(
            "estado IN ('ACTIVA', 'ANULADA')",
            name="estado_valido",
        ),
        CheckConstraint(
            "periodo_desde ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name="periodo_desde_formato",
        ),
        CheckConstraint(
            "periodo_hasta ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name="periodo_hasta_formato",
        ),
        CheckConstraint(
            "periodo_desde <= periodo_hasta",
            name="periodo_rango_valido",
        ),
        CheckConstraint(
            "char_length(trim(motivo)) >= 10",
            name="motivo_minimo",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_pegue: Mapped[int] = mapped_column(Integer, nullable=False)
    periodo_desde: Mapped[str] = mapped_column(String(7), nullable=False)
    periodo_hasta: Mapped[str] = mapped_column(String(7), nullable=False)
    referencia_documento: Mapped[str] = mapped_column(String(100), nullable=False)
    fecha_documento: Mapped[date] = mapped_column(Date, nullable=False)
    motivo: Mapped[str] = mapped_column(Text, nullable=False)
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    estado: Mapped[str] = mapped_column(String(20), nullable=False, server_default="ACTIVA")
    anulado_por: Mapped[int | None] = mapped_column(Integer)
    anulado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    motivo_anulacion: Mapped[str | None] = mapped_column(Text)
