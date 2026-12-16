"""Documentos de la junta (actas, convenios, etc. — RF-15)."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, ForeignKeyConstraint, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Documento(Base):
    __tablename__ = "documentos"
    __table_args__ = (
        ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_documentos_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
    )

    id_documento: Mapped[int] = mapped_column(Integer, primary_key=True)
    junta_id: Mapped[int] = mapped_column(
        ForeignKey("juntas.id_junta", ondelete="RESTRICT"), nullable=False
    )
    id_tipo_documento: Mapped[int] = mapped_column(
        ForeignKey("tipos_documento.id_tipo_documento", ondelete="RESTRICT"), nullable=False
    )
    numero: Mapped[str | None] = mapped_column(Text)
    titulo: Mapped[str] = mapped_column(Text, nullable=False)
    fecha_documento: Mapped[date | None] = mapped_column(Date)
    descripcion: Mapped[str | None] = mapped_column(Text)
    archivo_url: Mapped[str] = mapped_column(Text, nullable=False)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    creado_por: Mapped[int] = mapped_column(Integer, nullable=False)
