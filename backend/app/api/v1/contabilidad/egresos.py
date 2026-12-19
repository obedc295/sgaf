"""Rutas de egresos (CU-05 2a/2b/3–6, RF-09, RF-10, RNF-04).

Escritura con `gestionar_egresos`; lectura también para quien tenga
`ver_informes` (fiscalía supervisa sin registrar gastos).
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso, require_permiso_alguno
from app.schemas.cobros import ConceptoSalida
from app.schemas.egresos import (
    AnulacionEgresoEntrada,
    AnulacionEgresoSalida,
    EgresoEntrada,
    EgresoListadoSalida,
    EgresoSalida,
    FiltroEgresos,
)
from app.services.contabilidad import egresos as servicio

router = APIRouter(prefix="/api/v1", tags=["Egresos"])

ESCRITURA = require_permiso("gestionar_egresos")
LECTURA = require_permiso_alguno("gestionar_egresos", "ver_informes")


@router.get("/egresos/conceptos", response_model=list[ConceptoSalida])
def listar_conceptos_egreso(
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> list[ConceptoSalida]:
    """Conceptos de gasto activos (RF-10; excluye los de ingreso)."""
    return servicio.conceptos_egreso(db)


@router.get("/egresos", response_model=EgresoListadoSalida)
def listar_egresos(
    fecha_desde: date | None = Query(default=None),
    fecha_hasta: date | None = Query(default=None),
    id_concepto: int | None = Query(default=None, ge=1),
    proveedor: str | None = Query(default=None, max_length=200),
    id_comprobante: int | None = Query(default=None, ge=1),
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> EgresoListadoSalida:
    """CU-05 2b: egresos con filtros, totales por tipo y estado de anulación."""
    assert sesion.junta_id is not None
    filtros = FiltroEgresos(
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        id_concepto=id_concepto,
        proveedor=proveedor,
        id_comprobante=id_comprobante,
        pagina=pagina,
        por_pagina=por_pagina,
    )
    return servicio.listar_egresos(db, sesion.junta_id, filtros)


@router.post(
    "/egresos",
    status_code=status.HTTP_201_CREATED,
    response_model=EgresoSalida,
)
def crear_egreso(
    datos: EgresoEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> EgresoSalida:
    """CU-05 pasos 3–6: registra el egreso con su comprobante obligatorio."""
    assert sesion.junta_id is not None
    return servicio.crear_egreso(db, sesion.junta_id, sesion.id_usuario, datos)


@router.post("/egresos/{id_egreso}/anular", response_model=AnulacionEgresoSalida)
def anular_egreso(
    id_egreso: int,
    datos: AnulacionEgresoEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> AnulacionEgresoSalida:
    """CU-05 2a: anula sin borrar, con motivo y trazabilidad."""
    assert sesion.junta_id is not None
    return servicio.anular_egreso(db, sesion.junta_id, sesion.id_usuario, id_egreso, datos)
