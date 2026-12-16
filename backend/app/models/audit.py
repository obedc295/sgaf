"""Bitácora de auditoría (RNF-08): quién, cuándo, qué cambió.

`datos` guarda valores antes/después en jsonb. Se identifica al registro
afectado por nombre de tabla y número (sin FK), según el informe 6.4.6.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Integer,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Auditoria(Base):
    __tablename__ = "auditoria"
    __table_args__ = (
        ForeignKeyConstraint(
            ["id_usuario", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_auditoria_id_usuario_usuarios_juntas",
            ondelete="RESTRICT",
        ),
    )

    id_auditoria: Mapped[int] = mapped_column(BigInteger, Identity(always=False), primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    tabla: Mapped[str] = mapped_column(Text, nullable=False)
    id_registro: Mapped[int] = mapped_column(nullable=False)
    accion: Mapped[str] = mapped_column(Text, nullable=False)
    id_usuario: Mapped[int | None] = mapped_column(Integer)
    ocurrido_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    datos: Mapped[dict | None] = mapped_column(JSONB)
