"""Verificación pública de un recibo por su código (D-086).

Sin sesión ni permiso: el endpoint es el destino del QR que viaja en el
papel y debe poder consultarse desde cualquier teléfono. El código es un
token aleatorio de 96 bits (no enumerable) y la respuesta se limita a lo
impreso en el recibo; nunca expone identidad, teléfono, ubicación ni saldo.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Path
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.schemas.cobros import VerificacionReciboSalida
from app.services.cobros import recibos as servicio

router = APIRouter(prefix="/api/v1", tags=["Verificación"])


@router.get("/verificar/{codigo_verificacion}", response_model=VerificacionReciboSalida)
def verificar_recibo(
    codigo_verificacion: str = Path(min_length=8, max_length=32),
    db: Session = Depends(get_db),
) -> VerificacionReciboSalida:
    """Estado y detalle del recibo para comparar con el papel o el PDF."""
    return servicio.verificar_recibo(db, codigo_verificacion)
