"""Anulación de ingresos (CU-03 2d, RF-14, RNF-08).

No se borra ningún movimiento financiero: el ingreso conserva quién lo anuló,
cuándo y por qué, y las mensualidades que cubría vuelven a quedar pendientes
(el saldo y la mora se recalculan en la consulta, nunca se guardan).

Reglas aplicadas: motivo obligatorio, mes abierto (R5) y permiso
`anular_ingresos` verificado en la ruta.
"""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select, update
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Ingreso, Mensualidad
from app.schemas.cobros import AnulacionSalida
from app.services.cobros import comunes


def anular_ingreso(
    db: Session, junta_id: int, id_usuario: int, id_ingreso: int, motivo: str
) -> AnulacionSalida:
    """CU-03 2d: anula el ingreso y libera las mensualidades que cubría."""
    ingreso = db.get(Ingreso, id_ingreso)
    if ingreso is None or ingreso.junta_id != junta_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ingreso no encontrado.")
    if ingreso.anulado_en is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este ingreso ya está anulado.",
        )
    # R5: no se toca un ingreso de un mes ya cerrado.
    comunes.mes_abierto(db, junta_id, ingreso.fecha)

    texto = motivo.strip()
    if not texto:
        raise HTTPException(status_code=400, detail="Indique el motivo de la anulación.")

    condicion = and_(
        Mensualidad.junta_id == junta_id,
        Mensualidad.id_ingreso == ingreso.id_ingreso,
    )
    liberadas = int(db.scalar(select(func.count()).select_from(Mensualidad).where(condicion)) or 0)
    db.execute(update(Mensualidad).where(condicion).values(id_ingreso=None))

    ingreso.anulado_en = datetime.now(UTC)
    ingreso.anulado_por = id_usuario
    ingreso.motivo_anulacion = texto

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="ingresos",
        id_registro=ingreso.id_ingreso,
        accion="ANULAR_INGRESO",
        id_usuario=id_usuario,
        datos={
            "monto": str(ingreso.monto),
            "fecha": ingreso.fecha.isoformat(),
            "motivo": texto,
            "mensualidades_liberadas": liberadas,
        },
    )
    db.commit()

    assert ingreso.anulado_en is not None
    return AnulacionSalida(
        id_ingreso=ingreso.id_ingreso,
        fecha=ingreso.fecha,
        monto=ingreso.monto,
        anulado_en=ingreso.anulado_en,
        motivo_anulacion=texto,
        mensualidades_liberadas=liberadas,
    )
