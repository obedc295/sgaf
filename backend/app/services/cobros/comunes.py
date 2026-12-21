"""Utilidades compartidas del módulo de cobros (CU-03).

Reglas transversales: mes cerrado (R5), reserva atómica de correlativo y
búsqueda de conceptos de ingreso por nombre.
"""

from __future__ import annotations

from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import CierreMensual, Concepto, Correlativo

MESES = (
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
)


def nombre_mes(mes: int) -> str:
    return MESES[mes - 1]


def periodo_anio_mes(anio: int, mes: int) -> str:
    return f"{nombre_mes(mes)} de {anio}"


def mes_abierto(db: Session, junta_id: int, fecha: date) -> None:
    """R5: rechaza operaciones con fecha en un mes ya cerrado."""
    cierre = db.scalar(
        select(CierreMensual).where(
            CierreMensual.junta_id == junta_id,
            CierreMensual.anio == fecha.year,
            CierreMensual.mes == fecha.month,
            CierreMensual.cerrado_en.is_not(None),
        )
    )
    if cierre is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"El mes de {nombre_mes(fecha.month)} de {fecha.year} está cerrado.",
        )


def validar_periodo(anio: int, mes: int, dia: int = 1) -> None:
    """Rango válido, existencia de la fecha y no futura."""
    if not 1900 <= anio <= 2200:
        raise HTTPException(status_code=400, detail="Año fuera de rango.")
    if not 1 <= mes <= 12:
        raise HTTPException(status_code=400, detail="Mes debe estar entre 1 y 12.")
    try:
        f = date(anio, mes, dia)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail=f"La fecha {dia}/{mes}/{anio} no existe en el calendario.",
        ) from None
    hoy = date.today()
    if f > hoy:
        raise HTTPException(
            status_code=400,
            detail=(
                f"No se pueden generar mensualidades de un mes futuro "
                f"({f.isoformat()}); hoy es {hoy.isoformat()}."
            ),
        )


def concepto_por_nombre(db: Session, nombre: str) -> Concepto:
    concepto = db.scalar(select(Concepto).where(Concepto.nombre == nombre))
    if concepto is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Falta el concepto de ingreso «{nombre}» en el catálogo.",
        )
    return concepto


def conceptos_ingreso(db: Session) -> list[Concepto]:
    """Conceptos de ingreso activos (catálogo de la pantalla de cobro)."""
    return list(
        db.execute(
            select(Concepto)
            .where(Concepto.es_ingreso.is_(True), Concepto.activo.is_(True))
            .order_by(Concepto.nombre)
        )
        .scalars()
        .all()
    )


def reservar_correlativo(db: Session, junta_id: int, serie: str) -> int:
    """Incremento atómico del contador de la junta (RF-07).

    `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` toma un bloqueo de fila:
    dos cobros simultáneos nunca reciben el mismo número y el bloqueo se
    libera al confirmar la transacción del cobro.
    """
    sentencia = (
        insert(Correlativo)
        .values(junta_id=junta_id, serie=serie, ultimo_numero=1)
        .on_conflict_do_update(
            index_elements=[Correlativo.junta_id, Correlativo.serie],
            set_={"ultimo_numero": Correlativo.ultimo_numero + 1},
        )
        .returning(Correlativo.ultimo_numero)
    )
    numero = db.execute(sentencia).scalar_one()
    return int(numero)
