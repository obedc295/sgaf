"""Servicio de lugares: jerarquía de ubicaciones del padrón (D-009).

Solo se crean hojas nuevas: no pueden formarse ciclos en la jerarquía y un
padre de otra junta responde 404.
"""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import EstadoPegue, Lugar
from app.schemas.lugares import LugarEntrada, LugarSalida


def lugar_o_404(db: Session, junta_id: int, id_lugar: int) -> Lugar:
    lugar = db.scalar(select(Lugar).where(Lugar.id_lugar == id_lugar, Lugar.junta_id == junta_id))
    if lugar is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lugar no encontrado")
    return lugar


def salida(lugar: Lugar) -> LugarSalida:
    return LugarSalida(
        id_lugar=lugar.id_lugar,
        ubicacion=lugar.ubicacion,
        tipo_lugar=lugar.tipo_lugar,
        id_lugar_padre=lugar.id_lugar_padre,
        latitud=float(lugar.latitud) if lugar.latitud is not None else None,
        longitud=float(lugar.longitud) if lugar.longitud is not None else None,
    )


def listar_lugares(db: Session, junta_id: int) -> list[LugarSalida]:
    filas = db.execute(
        select(Lugar).where(Lugar.junta_id == junta_id).order_by(Lugar.ubicacion)
    ).scalars()
    return [salida(lugar) for lugar in filas]


def crear_lugar(db: Session, junta_id: int, id_usuario: int, entrada: LugarEntrada) -> LugarSalida:
    """Alta de un lugar (CU-02 5a) en la jerarquía propia."""
    id_lugar = resolver_lugar(db, junta_id, None, entrada)
    assert id_lugar is not None
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="lugares",
        id_registro=id_lugar,
        accion="CREA_LUGAR",
        id_usuario=id_usuario,
        datos={"ubicacion": entrada.ubicacion, "tipo_lugar": entrada.tipo_lugar},
    )
    db.commit()
    lugar = db.get(Lugar, id_lugar)
    assert lugar is not None
    return salida(lugar)


def resolver_lugar(
    db: Session, junta_id: int, id_lugar: int | None, nuevo: LugarEntrada | None
) -> int | None:
    """Crea el lugar si viene `lugar_nuevo`; si no, valida el `id_lugar`."""
    if nuevo is not None:
        if nuevo.id_lugar_padre is not None:
            lugar_o_404(db, junta_id, nuevo.id_lugar_padre)
        fila = Lugar(junta_id=junta_id, **nuevo.model_dump())
        db.add(fila)
        db.flush()
        return fila.id_lugar
    if id_lugar is not None:
        lugar_o_404(db, junta_id, id_lugar)
    return id_lugar


def listar_estados_conexion(db: Session) -> list[dict]:
    """Catálogo global `estados_pegue` (ACTIVO/INACTIVO)."""
    filas = db.execute(select(EstadoPegue).order_by(EstadoPegue.nombre)).scalars()
    return [{"id_estado_pegue": e.id_estado_pegue, "nombre": e.nombre} for e in filas]
