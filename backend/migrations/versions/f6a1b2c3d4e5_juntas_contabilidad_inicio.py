"""Agrega mes de inicio contable explícito a `juntas`.

Permite que cada junta defina explícitamente el año y mes desde el cual
inicia su contabilidad formal (cierres y continuidad de saldo), en lugar
de inferirlo desde el primer movimiento histórico registrado.

Revisión: f6a1b2c3d4e5
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "f6a1b2c3d4e5"
down_revision = "e5f9a3b4c1d2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "juntas",
        sa.Column("contabilidad_inicio_anio", sa.Integer(), nullable=True),
    )
    op.add_column(
        "juntas",
        sa.Column("contabilidad_inicio_mes", sa.Integer(), nullable=True),
    )
    op.create_check_constraint(
        "ck_juntas_contabilidad_inicio_mes_rango",
        "juntas",
        "contabilidad_inicio_mes IS NULL OR "
        "(contabilidad_inicio_mes >= 1 AND contabilidad_inicio_mes <= 12)",
    )
    op.create_check_constraint(
        "ck_juntas_contabilidad_inicio_par",
        "juntas",
        "(contabilidad_inicio_anio IS NULL) = (contabilidad_inicio_mes IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_juntas_contabilidad_inicio_par", "juntas", type_="check")
    op.drop_constraint("ck_juntas_contabilidad_inicio_mes_rango", "juntas", type_="check")
    op.drop_column("juntas", "contabilidad_inicio_mes")
    op.drop_column("juntas", "contabilidad_inicio_anio")
