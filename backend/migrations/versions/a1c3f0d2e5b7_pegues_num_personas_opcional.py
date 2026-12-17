"""pegues.num_personas opcional (conexiones sin número registrado).

Requerido por CU-02 2e y CU-03 2a del informe: el tesorero puede filtrar y
completar conexiones que aún no tienen número de personas; el alta lo exige
desde la aplicación, pero la columna admite NULL para importación y casos
pendientes de censo.

Revisión: a1c3f0d2e5b7 (Fase 06)
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "a1c3f0d2e5b7"
down_revision = "822b0ba98b76"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "pegues",
        "num_personas",
        existing_type=sa.Integer(),
        nullable=True,
    )


def downgrade() -> None:
    # Antes de volver a NOT NULL no deben quedar filas sin número; se
    # eliminan solo si existen (imposible en el flujo de la aplicación).
    op.execute("DELETE FROM pegues WHERE num_personas IS NULL")
    op.alter_column(
        "pegues",
        "num_personas",
        existing_type=sa.Integer(),
        nullable=False,
    )
