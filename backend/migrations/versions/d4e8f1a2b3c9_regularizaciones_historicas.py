"""Crea la tabla `regularizaciones_historicas` (aislamiento multijunta).

Permite registrar regularizaciones de meses atrasados respaldadas por
recibos físicos de administraciones anteriores, sin movimiento de caja ni
alterar `fecha_instalacion`.

Revisión: d4e8f1a2b3c9
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "d4e8f1a2b3c9"
down_revision = "76e41c1d3a77"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "regularizaciones_historicas",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("junta_id", sa.Integer(), nullable=False),
        sa.Column("id_pegue", sa.Integer(), nullable=False),
        sa.Column("periodo_desde", sa.String(length=7), nullable=False),
        sa.Column("periodo_hasta", sa.String(length=7), nullable=False),
        sa.Column("referencia_documento", sa.String(length=100), nullable=False),
        sa.Column("fecha_documento", sa.Date(), nullable=False),
        sa.Column("motivo", sa.Text(), nullable=False),
        sa.Column("creado_por", sa.Integer(), nullable=False),
        sa.Column(
            "creado_en",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["junta_id"],
            ["juntas.id_junta"],
            name="fk_regularizaciones_historicas_junta_id_juntas",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["id_pegue", "junta_id"],
            ["pegues.id_pegue", "pegues.junta_id"],
            name="fk_regularizaciones_historicas_id_pegue_pegues",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["creado_por", "junta_id"],
            ["usuarios_juntas.id_usuario", "usuarios_juntas.junta_id"],
            name="fk_regularizaciones_historicas_creado_por_usuarios_juntas",
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint(
            "periodo_desde ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name="ck_regularizaciones_historicas_periodo_desde_formato",
        ),
        sa.CheckConstraint(
            "periodo_hasta ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name="ck_regularizaciones_historicas_periodo_hasta_formato",
        ),
        sa.CheckConstraint(
            "periodo_desde <= periodo_hasta",
            name="ck_regularizaciones_historicas_periodo_rango_valido",
        ),
        sa.CheckConstraint(
            "char_length(trim(motivo)) >= 10",
            name="ck_regularizaciones_historicas_motivo_minimo",
        ),
    )
    op.create_index(
        "ix_regularizaciones_historicas_junta_pegue",
        "regularizaciones_historicas",
        ["junta_id", "id_pegue"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_regularizaciones_historicas_junta_pegue",
        table_name="regularizaciones_historicas",
    )
    op.drop_table("regularizaciones_historicas")
