"""Control de contraseñas y bloqueo de intentos en `usuarios`.

- `debe_cambiar_password`: forzado al crear o restablecer una contraseña;
  el usuario debe cambiarla en el próximo inicio de sesión.
- `intentos_fallidos` / `bloqueado_hasta`: límite de 5 intentos seguidos
  con bloqueo temporal de 15 minutos persistido en BD (sobrevive reinicios;
  el límite en memoria de `core/rate_limit` queda solo para usuarios
  inexistentes, donde no hay fila que acumular).

Revisión: b7e2f4a91c33 (Fase 14)
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "b7e2f4a91c33"
down_revision = "a1c3f0d2e5b7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "usuarios",
        sa.Column(
            "debe_cambiar_password",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "usuarios",
        sa.Column(
            "intentos_fallidos",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column(
        "usuarios",
        sa.Column("bloqueado_hasta", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("usuarios", "bloqueado_hasta")
    op.drop_column("usuarios", "intentos_fallidos")
    op.drop_column("usuarios", "debe_cambiar_password")
