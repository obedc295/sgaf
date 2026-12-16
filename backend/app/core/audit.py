"""Registro en la bitácora `auditoria` (RNF-08, D-030).

Solo admite filas con junta; el commit lo hace quien invoca para mantener
las operaciones dentro de su transacción.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import Auditoria


def registrar_auditoria(
    db: Session,
    *,
    junta_id: int,
    tabla: str,
    id_registro: int,
    accion: str,
    id_usuario: int | None = None,
    datos: dict[str, Any] | None = None,
) -> None:
    db.add(
        Auditoria(
            junta_id=junta_id,
            tabla=tabla,
            id_registro=id_registro,
            accion=accion,
            id_usuario=id_usuario,
            datos=datos,
        )
    )
