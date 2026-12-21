"""Tarifas de la junta (RF-02, D-026).

El cobro por mensualidad es `cargo_base + valor_x_persona × personas`.
La tarifa activa es la vigente; al crear una nueva se desactivan las
anteriores. Los montos ya copiados a mensualidades nunca se recalculan.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Tarifa
from app.schemas.cobros import TarifaEntrada, TarifaSalida


def a_salida(t: Tarifa) -> TarifaSalida:
    return TarifaSalida(
        id_tarifa=t.id_tarifa,
        descripcion=t.descripcion,
        cargo_base=t.cargo_base,
        valor_x_persona=t.valor_x_persona,
        vigente_desde=t.vigente_desde,
        activa=t.activa,
    )


def listar_tarifas(db: Session, junta_id: int) -> list[TarifaSalida]:
    """Tarifas de la junta, la vigente primero."""
    filas = (
        db.execute(
            select(Tarifa)
            .where(Tarifa.junta_id == junta_id)
            .order_by(Tarifa.activa.desc(), Tarifa.vigente_desde.desc(), Tarifa.id_tarifa.desc())
        )
        .scalars()
        .all()
    )
    return [a_salida(t) for t in filas]


def crear_tarifa(db: Session, junta_id: int, id_usuario: int, datos: TarifaEntrada) -> TarifaSalida:
    """Crea la nueva tarifa vigente y desactiva las anteriores de la junta."""
    if datos.cargo_base < 0 or datos.valor_x_persona < 0:
        raise HTTPException(status_code=400, detail="Los montos no pueden ser negativos.")

    anteriores = (
        db.execute(
            select(Tarifa)
            .where(Tarifa.junta_id == junta_id, Tarifa.activa.is_(True))
            .with_for_update()
        )
        .scalars()
        .all()
    )
    for vieja in anteriores:
        vieja.activa = False

    tarifa = Tarifa(
        junta_id=junta_id,
        descripcion=datos.descripcion.strip(),
        cargo_base=datos.cargo_base,
        valor_x_persona=datos.valor_x_persona,
        vigente_desde=datos.vigente_desde,
        activa=True,
    )
    db.add(tarifa)
    db.flush()
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="tarifas",
        id_registro=tarifa.id_tarifa,
        accion="CREA_TARIFA",
        id_usuario=id_usuario,
        datos={
            "cargo_base": str(datos.cargo_base),
            "valor_x_persona": str(datos.valor_x_persona),
            "vigente_desde": datos.vigente_desde.isoformat(),
            "desactivadas": [t.id_tarifa for t in anteriores],
        },
    )
    db.commit()
    db.refresh(tarifa)
    return a_salida(tarifa)


def tarifa_vigente(db: Session, junta_id: int, fecha: date | None = None) -> Tarifa:
    """Tarifa activa de la junta aplicable en `fecha` (hoy por defecto).

    400 si aún no existe ninguna (D-026) o si la única vigente empezaría
    después de `fecha`.
    """
    fecha = fecha or date.today()
    tarifa = db.scalar(
        select(Tarifa)
        .where(
            Tarifa.junta_id == junta_id,
            Tarifa.vigente_desde <= fecha,
        )
        .order_by(Tarifa.vigente_desde.desc(), Tarifa.id_tarifa.desc())
    )
    if tarifa is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No hay tarifa vigente. Cree una tarifa antes de generar mensualidades.",
        )
    return tarifa


def monto_mensualidad(tarifa: Tarifa, num_personas: int) -> Decimal:
    """Cargo congelado de una mensualidad: base + valor × personas (CU-03 2a)."""
    return tarifa.cargo_base + tarifa.valor_x_persona * Decimal(num_personas)
