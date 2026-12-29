"""Agrega estado y campos de anulación a `regularizaciones_historicas`.

Permite anular una regularización histórica conservando el registro para
auditoría (sin borrado físico) y distinguir las activas de las anuladas.

Revisión: e5f9a3b4c1d2
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "e5f9a3b4c1d2"
down_revision = "d4e8f1a2b3c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "regularizaciones_historicas",
        sa.Column(
            "estado",
            sa.String(length=20),
            nullable=False,
            server_default="ACTIVA",
        ),
    )
    op.add_column(
        "regularizaciones_historicas",
        sa.Column("anulado_por", sa.Integer(), nullable=True),
    )
    op.add_column(
        "regularizaciones_historicas",
        sa.Column("anulado_en", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "regularizaciones_historicas",
        sa.Column("motivo_anulacion", sa.Text(), nullable=True),
    )
    op.create_foreign_key(
        "fk_regularizaciones_historicas_anulado_por_usuarios_juntas",
        "regularizaciones_historicas",
        "usuarios_juntas",
        ["anulado_por", "junta_id"],
        ["id_usuario", "junta_id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_regularizaciones_historicas_estado_valido",
        "regularizaciones_historicas",
        "estado IN ('ACTIVA', 'ANULADA')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_regularizaciones_historicas_estado_valido",
        "regularizaciones_historicas",
        type_="check",
    )
    op.drop_constraint(
        "fk_regularizaciones_historicas_anulado_por_usuarios_juntas",
        "regularizaciones_historicas",
        type_="foreignkey",
    )
    op.drop_column("regularizaciones_historicas", "motivo_anulacion")
    op.drop_column("regularizaciones_historicas", "anulado_en")
    op.drop_column("regularizaciones_historicas", "anulado_por")
    op.drop_column("regularizaciones_historicas", "estado")
