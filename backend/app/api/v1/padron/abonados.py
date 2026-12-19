"""Rutas de abonados: listado con filtros, ficha, alta en un paso y edición."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.schemas.abonados import (
    AbonadoDetalleSalida,
    AbonadoListadoSalida,
    AbonadoNuevoEntrada,
)
from app.schemas.personas import PersonaPatchEntrada
from app.services.padron import abonados as servicio
from app.services.padron import personas as servicio_personas

router = APIRouter(prefix="/api/v1", tags=["Padrón"])


@router.get("/abonados", response_model=AbonadoListadoSalida)
def listar_abonados(
    q: str | None = Query(default=None, max_length=100),
    estado: str | None = Query(default=None, max_length=30),
    id_lugar: int | None = None,
    sin_personas: bool = False,
    cortado: bool = False,
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> AbonadoListadoSalida:
    """CU-02 2d: listado con búsqueda, filtros y totales."""
    assert sesion.junta_id is not None
    return servicio.listar_abonados(
        db,
        sesion.junta_id,
        q=q,
        estado=estado,
        id_lugar=id_lugar,
        sin_personas=sin_personas,
        cortado=cortado,
        pagina=pagina,
        por_pagina=por_pagina,
    )


@router.get("/abonados/{id_persona}", response_model=AbonadoDetalleSalida)
def ver_abonado(
    id_persona: int,
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> AbonadoDetalleSalida:
    """Ficha del abonado: datos personales y todas sus conexiones."""
    assert sesion.junta_id is not None
    return servicio.ver_abonado(db, sesion.junta_id, id_persona)


@router.post("/abonados", status_code=status.HTTP_201_CREATED, response_model=AbonadoDetalleSalida)
def crear_abonado(
    datos: AbonadoNuevoEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_datos_maestros")),
    db: Session = Depends(get_db),
) -> AbonadoDetalleSalida:
    """CU-02 flujo básico 3–8: persona + conexión + titular vigente."""
    assert sesion.junta_id is not None
    return servicio.crear_abonado(db, sesion.junta_id, sesion.id_usuario, datos)


@router.patch("/abonados/{id_persona}", response_model=AbonadoDetalleSalida)
def modificar_persona(
    id_persona: int,
    datos: PersonaPatchEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_datos_maestros")),
    db: Session = Depends(get_db),
) -> AbonadoDetalleSalida:
    """CU-02 2a (datos personales). La identidad sigue única por junta."""
    assert sesion.junta_id is not None
    return servicio_personas.modificar_persona(
        db, sesion.junta_id, sesion.id_usuario, id_persona, datos
    )
