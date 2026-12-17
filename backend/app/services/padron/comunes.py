"""Consultas y mapeos compartidos del padrón (CU-02).

Funciones reutilizables por los servicios de abonados, conexiones, personas
y lugares. Todas las consultas van filtradas por `junta_id` (aislamiento
D-020): un id ajeno responde 404 y nunca se confía en un `junta_id` del
navegador. Los errores de negocio se reportan con `HTTPException` de
FastAPI (monolito D-002: la capa de servicio conoce el código HTTP).
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import ColumnElement

from app.models import (
    Concepto,
    Corte,
    EstadoPegue,
    Ingreso,
    Lugar,
    Pegue,
    Persona,
    TareaConexion,
    Titularidad,
)
from app.schemas.conexiones import ConexionSalida
from app.schemas.personas import PersonaSalida

ESTADO_ACTIVO = "ACTIVO"
ESTADO_INACTIVO = "INACTIVO"


# ------------------------------------------------------------ identidad


def clave(id_persona: int) -> str:
    """Clave visible del abonado (D-036): `A-00001`."""
    return f"A-{id_persona:05d}"


def persona_salida(p: Persona) -> PersonaSalida:
    return PersonaSalida(
        id_persona=p.id_persona,
        clave=clave(p.id_persona),
        nombre_completo=p.nombre_completo,
        identidad=p.identidad,
        telefono=p.telefono,
    )


def persona_o_404(db: Session, junta_id: int, id_persona: int) -> Persona:
    persona = db.scalar(
        select(Persona).where(Persona.id_persona == id_persona, Persona.junta_id == junta_id)
    )
    if persona is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Persona no encontrada")
    return persona


def pegue_o_404(db: Session, junta_id: int, id_pegue: int) -> Pegue:
    pegue = db.scalar(select(Pegue).where(Pegue.id_pegue == id_pegue, Pegue.junta_id == junta_id))
    if pegue is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conexión no encontrada")
    return pegue


def parsear_clave(q: str) -> int | None:
    """`A-00012` o `12` → id_persona; None si no parece una clave."""
    texto = q.strip().upper()
    if texto.startswith("A-"):
        texto = texto[2:]
    return int(texto) if texto.isdigit() else None


def condiciones_persona(junta_id: int, q: str | None) -> list[ColumnElement[bool]]:
    """Filtro de personas por texto libre: nombre, identidad o clave (D-036)."""
    conds: list[ColumnElement[bool]] = [Persona.junta_id == junta_id]
    if q and q.strip():
        texto = f"%{q.strip()}%"
        alternativas: list[ColumnElement[bool]] = [
            Persona.nombre_completo.ilike(texto),
            Persona.identidad.ilike(texto),
        ]
        id_q = parsear_clave(q)
        if id_q is not None:
            alternativas.append(Persona.id_persona == id_q)
        conds.append(or_(*alternativas))
    return conds


# ------------------------------------------------------ estados de conexión


def id_estado(db: Session, nombre: str) -> int:
    fila = db.scalar(select(EstadoPegue).where(EstadoPegue.nombre == nombre))
    if fila is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Estado de conexión desconocido: {nombre}",
        )
    return fila.id_estado_pegue


def nombre_estado(db: Session, id_estado_pegue: int) -> str:
    estado = db.get(EstadoPegue, id_estado_pegue)
    return estado.nombre if estado else ""


# ------------------------------------------------------- cortes y titulares


def titular_vigente(db: Session, junta_id: int, id_pegue: int) -> Titularidad | None:
    return db.scalar(
        select(Titularidad).where(
            Titularidad.junta_id == junta_id,
            Titularidad.id_pegue == id_pegue,
            Titularidad.fecha_fin.is_(None),
        )
    )


def corte_abierto(db: Session, junta_id: int, id_pegue: int) -> Corte | None:
    return db.scalar(
        select(Corte).where(
            Corte.junta_id == junta_id,
            Corte.id_pegue == id_pegue,
            Corte.fecha_reconexion.is_(None),
        )
    )


def existe_corte_abierto(junta_id: int, columna_pegue: Any) -> ColumnElement[bool]:
    """Condición SQL: la conexión tiene un corte sin reconectar."""
    return exists().where(
        and_(
            Corte.id_pegue == columna_pegue,
            Corte.junta_id == junta_id,
            Corte.fecha_reconexion.is_(None),
        )
    )


# ------------------------------------------------------------- proyecciones


def ubicacion(db: Session, pegue: Pegue) -> str | None:
    if pegue.id_lugar is None:
        return None
    lugar = db.get(Lugar, pegue.id_lugar)
    return lugar.ubicacion if lugar else None


def conexion_salida(
    db: Session, pegue: Pegue, titular: Titularidad | None, junta_id: int
) -> ConexionSalida:
    persona: PersonaSalida | None = None
    if titular is not None:
        persona = persona_salida(persona_o_404(db, junta_id, titular.id_persona))
    return ConexionSalida(
        id_pegue=pegue.id_pegue,
        estado=nombre_estado(db, pegue.id_estado_pegue),
        cortada=corte_abierto(db, junta_id, pegue.id_pegue) is not None,
        ubicacion=ubicacion(db, pegue),
        num_personas=pegue.num_personas,
        costo_conexion=pegue.costo_conexion,
        fecha_instalacion=pegue.fecha_instalacion,
        titular=persona,
    )


def parejas_de_persona(
    db: Session, junta_id: int, id_persona: int
) -> list[tuple[Pegue, Titularidad]]:
    """Conexiones vigentes de una persona con su titularidad actual."""
    return list(
        db.execute(
            select(Pegue, Titularidad)
            .join(
                Titularidad,
                and_(
                    Titularidad.id_pegue == Pegue.id_pegue,
                    Titularidad.junta_id == junta_id,
                    Titularidad.fecha_fin.is_(None),
                ),
            )
            .where(Pegue.junta_id == junta_id, Titularidad.id_persona == id_persona)
            .order_by(Pegue.id_pegue)
        ).all()
    )


def conexiones_de_persona(db: Session, junta_id: int, id_persona: int) -> list[ConexionSalida]:
    return [
        conexion_salida(db, pegue, tit, junta_id)
        for pegue, tit in parejas_de_persona(db, junta_id, id_persona)
    ]


def saldo_conexion(db: Session, junta_id: int, pegue: Pegue) -> Decimal:
    """Costo − tareas − efectivo del concepto conexión vigente (CU-03 2b)."""
    concepto = db.scalar(select(Concepto).where(Concepto.nombre == "Conexión (pago en efectivo)"))
    pagado_efectivo: Decimal = Decimal("0")
    if concepto is not None:
        pagado_efectivo = db.scalar(
            select(func.coalesce(func.sum(Ingreso.monto), 0)).where(
                Ingreso.junta_id == junta_id,
                Ingreso.id_pegue == pegue.id_pegue,
                Ingreso.id_concepto == concepto.id_concepto,
                Ingreso.anulado_en.is_(None),
            )
        ) or Decimal("0")
    pagado_tareas = db.scalar(
        select(func.coalesce(func.sum(TareaConexion.valor_equivalente), 0)).where(
            TareaConexion.junta_id == junta_id, TareaConexion.id_pegue == pegue.id_pegue
        )
    ) or Decimal("0")
    return pegue.costo_conexion - pagado_tareas - pagado_efectivo
