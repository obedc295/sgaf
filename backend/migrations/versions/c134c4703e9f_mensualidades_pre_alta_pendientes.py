"""Elimina mensualidades pendientes anteriores a la fecha de alta.

Saneamiento aprobado (D-079/D-083): la regla de generación ya no crea cargos
anteriores a la fecha de la conexión, pero la base de capacitación conservaba
1,003 mensualidades PENDIENTES generadas antes del alta (L 100,300 de deuda
falsa). Se borran solo las pendientes (`id_ingreso IS NULL`); las pagadas se
conservan como historial financiero. El respaldo previo con
`backend/scripts/backup.sh` es la reversión: el borrado no se puede deshacer
desde la migración.

Revisión: c134c4703e9f (2026-12-24, saneamiento D-083)
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "c134c4703e9f"
down_revision = "b7e2f4a91c33"
branch_labels = None
depends_on = None

# Mismo criterio que `fecha_alta` en services/cobros/mensualidades.py: un
# período es anterior al alta si es menor que (año, mes) de `fecha_instalacion`
# o, en su defecto, de `creado_en`.
BORRAR_PRE_ALTA = sa.text(
    """
    DELETE FROM mensualidades m
    USING pegues p
    WHERE p.id_pegue = m.id_pegue
      AND p.junta_id = m.junta_id
      AND m.id_ingreso IS NULL
      AND (m.anio, m.mes) < (
        EXTRACT(YEAR FROM COALESCE(p.fecha_instalacion, p.creado_en))::int,
        EXTRACT(MONTH FROM COALESCE(p.fecha_instalacion, p.creado_en))::int
      )
    """
)


def upgrade() -> None:
    bind = op.get_bind()
    filas = bind.execute(BORRAR_PRE_ALTA).rowcount
    print(f"[migración c134c4703e9f] mensualidades pendientes pre-alta eliminadas: {filas}")


def downgrade() -> None:
    # Borrado de saneamiento irreversible: el respaldo previo
    # (backend/scripts/backup.sh) es la única reversión. Solo se retrocede
    # el registro de la migración.
    pass
