"""Código de verificación en `recibos` para el QR anti-falsificación.

Columna nullable sin backfill (decisión del usuario): solo los recibos
emitidos a partir de esta migración reciben un `secrets.token_urlsafe(12)`
al crearse. Los anteriores quedan con NULL y no son verificables por el
endpoint público; regenerar su PDF tampoco incluye QR.

Revisión: 76e41c1d3a77 (D-086)
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "76e41c1d3a77"
down_revision = "c134c4703e9f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "recibos",
        sa.Column("codigo_verificacion", sa.String(length=32), nullable=True),
    )
    # Único global (no por junta): el código es un token aleatorio de 96 bits
    # y es la credencial del enlace público de verificación.
    op.create_unique_constraint(
        "uq_recibos_codigo_verificacion",
        "recibos",
        ["codigo_verificacion"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_recibos_codigo_verificacion", "recibos", type_="unique")
    op.drop_column("recibos", "codigo_verificacion")
