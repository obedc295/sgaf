"""Rutas de contabilidad: control mensual y cierre de mes (CU-05 2d–2e).

Escritura con `gestionar_cierres`; lectura también para `ver_informes`.
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso, require_permiso_alguno
from app.schemas.conexiones import RegularizacionesReporteSalida
from app.schemas.egresos import (
    CierreEntrada,
    CierreSalida,
    ControlMensualSalida,
    EstadosMesesSalida,
    ReaperturaEntrada,
    ReaperturaSalida,
    SaldoInicialEntrada,
)
from app.services.contabilidad import cierres as servicio
from app.services.padron import regularizaciones as servicio_regularizaciones

router = APIRouter(prefix="/api/v1", tags=["Contabilidad"])

ESCRITURA = require_permiso("gestionar_cierres")
LECTURA = require_permiso_alguno("gestionar_cierres", "ver_informes")


@router.get("/contabilidad/meses", response_model=EstadosMesesSalida)
def estados_meses(
    anio: int = Query(..., ge=1900, le=2200),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> EstadosMesesSalida:
    """CU-05 paso 1: estado (abierto/cerrado) de los meses del año."""
    assert sesion.junta_id is not None
    return servicio.estados_meses(db, sesion.junta_id, anio)


@router.get("/contabilidad/control-mensual", response_model=ControlMensualSalida)
def control_mensual(
    anio: int = Query(..., ge=1900, le=2200),
    mes: int = Query(..., ge=1, le=12),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ControlMensualSalida:
    """CU-05 2d: saldo inicial, ingresos/egresos y saldo final del período.

    RF-11: incluye el detalle numerado de movimientos del Control.
    """
    assert sesion.junta_id is not None
    return servicio.control_mensual(db, sesion.junta_id, anio, mes, con_movimientos=True)


@router.post("/contabilidad/saldo-inicial", response_model=ControlMensualSalida)
def establecer_saldo_inicial(
    datos: SaldoInicialEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ControlMensualSalida:
    """CU-05 2d: la junta digita o actualiza el saldo inicial del mes de inicio (D-053)."""
    assert sesion.junta_id is not None
    return servicio.establecer_saldo_inicial(db, sesion.junta_id, sesion.id_usuario, datos)


@router.put("/contabilidad/inicio-contable", response_model=ControlMensualSalida)
def cambiar_inicio_contable(
    datos: SaldoInicialEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ControlMensualSalida:
    """Reubica el mes de inicio contable mientras no exista ningún período cerrado."""
    assert sesion.junta_id is not None
    return servicio.cambiar_inicio_contable(db, sesion.junta_id, sesion.id_usuario, datos)


@router.post(
    "/contabilidad/cierres",
    status_code=status.HTTP_201_CREATED,
    response_model=CierreSalida,
)
def cerrar_mes(
    datos: CierreEntrada,
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> CierreSalida:
    """CU-05 2e: congela el mes, traslada el saldo y bloquea el período (R5)."""
    assert sesion.junta_id is not None
    return servicio.cerrar_mes(db, sesion.junta_id, sesion.id_usuario, datos)


@router.post(
    "/contabilidad/periodos/{anio}/{mes}/reabrir",
    response_model=ReaperturaSalida,
)
def reabrir_mes(
    datos: ReaperturaEntrada,
    anio: int = Path(..., ge=1900, le=2200),
    mes: int = Path(..., ge=1, le=12),
    sesion: SesionActual = Depends(ESCRITURA),
    db: Session = Depends(get_db),
) -> ReaperturaSalida:
    """Reabre el último mes cerrado (permiso `gestionar_cierres`: TESORERIA/ADMIN_JUNTA)."""
    assert sesion.junta_id is not None
    return servicio.reabrir_mes(db, sesion.junta_id, sesion.id_usuario, anio, mes, datos)
@router.get(
    "/contabilidad/regularizaciones",
    response_model=RegularizacionesReporteSalida,
)
def listar_reporte_regularizaciones(
    estado: str | None = Query(default=None, max_length=20),
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> RegularizacionesReporteSalida:
    """Reporte consolidado de regularizaciones históricas de la junta (sin afectar caja)."""
    assert sesion.junta_id is not None
    return servicio_regularizaciones.reporte_regularizaciones(
        db,
        sesion.junta_id,
        estado=estado,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
    )
