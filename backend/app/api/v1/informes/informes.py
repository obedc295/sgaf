"""Rutas de informes, tablero y exportaciones (Fase 10: RF-11, RF-12).

Lectura con `ver_informes`; la exportación (PDF/CSV) exige
`exportar_informes` (sembrado desde la Fase 03). Todo es lectura: los
informes no escriben ni tocan períodos cerrados (R5 no aplica aquí).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso
from app.models import Junta
from app.schemas.informes import InformeFinancieroSalida, ResumenInicioSalida
from app.services.contabilidad import cierres
from app.services.informes import financiero as servicio
from app.services.informes import pdf as documentos

router = APIRouter(prefix="/api/v1", tags=["Informes"])

LECTURA = require_permiso("ver_informes")
EXPORTAR = require_permiso("exportar_informes")


def _junta(db: Session, junta_id: int) -> Junta:
    junta = db.get(Junta, junta_id)
    if junta is None:  # la sesión ya validó la membresía; defensa extra
        raise AssertionError("Junta de la sesión inexistente.")
    return junta


@router.get("/informes/resumen", response_model=ResumenInicioSalida)
def resumen_inicio(
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> ResumenInicioSalida:
    """Tablero de Inicio: mes en curso y estado de abonados."""
    assert sesion.junta_id is not None
    return servicio.resumen_inicio(db, sesion.junta_id)


@router.get("/informes/financiero", response_model=InformeFinancieroSalida)
def informe_financiero(
    anio: int = Query(..., ge=1900, le=2200),
    mes: int = Query(..., ge=1, le=12),
    sesion: SesionActual = Depends(LECTURA),
    db: Session = Depends(get_db),
) -> InformeFinancieroSalida:
    """RF-12: Informe Financiero General del período."""
    assert sesion.junta_id is not None
    return servicio.informe_financiero(db, sesion.junta_id, anio, mes)


@router.get("/informes/financiero/archivo")
def archivo_informe_financiero(
    anio: int = Query(..., ge=1900, le=2200),
    mes: int = Query(..., ge=1, le=12),
    sesion: SesionActual = Depends(EXPORTAR),
    db: Session = Depends(get_db),
) -> Response:
    """RF-12: PDF del Informe Financiero General (se genera al vuelo)."""
    assert sesion.junta_id is not None
    junta = _junta(db, sesion.junta_id)
    informe = servicio.informe_financiero(db, sesion.junta_id, anio, mes)
    contenido = documentos.construir_informe(
        nombre_junta=junta.nombre, codigo_junta=junta.codigo, informe=informe
    )
    return Response(
        content=contenido,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="informe_financiero_{anio}-{mes:02d}.pdf"'
        },
    )


@router.get("/informes/control/archivo")
def archivo_control_mensual(
    anio: int = Query(..., ge=1900, le=2200),
    mes: int = Query(..., ge=1, le=12),
    sesion: SesionActual = Depends(EXPORTAR),
    db: Session = Depends(get_db),
) -> Response:
    """RF-11: PDF del Control de Ingresos y Egresos con sus movimientos."""
    assert sesion.junta_id is not None
    junta = _junta(db, sesion.junta_id)
    control = cierres.control_mensual(db, sesion.junta_id, anio, mes, con_movimientos=True)
    contenido = documentos.construir_control(
        nombre_junta=junta.nombre, codigo_junta=junta.codigo, control=control
    )
    nombre = f"control_ingresos_egresos_{anio}-{mes:02d}.pdf"
    return Response(
        content=contenido,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{nombre}"'},
    )


@router.get("/informes/abonados.csv")
def archivo_abonados_csv(
    q: str | None = Query(default=None, max_length=100),
    estado: str | None = Query(default=None, max_length=30),
    id_lugar: int | None = Query(default=None, ge=1),
    sin_personas: bool = Query(default=False),
    cortado: bool = Query(default=False),
    sesion: SesionActual = Depends(EXPORTAR),
    db: Session = Depends(get_db),
) -> Response:
    """CU-02 2d: exporta el listado completo con los filtros aplicados."""
    assert sesion.junta_id is not None
    contenido = servicio.csv_abonados(
        db,
        sesion.junta_id,
        q=q,
        estado=estado,
        id_lugar=id_lugar,
        sin_personas=sin_personas,
        cortado=cortado,
    )
    return Response(
        content=contenido,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="abonados.csv"'},
    )


@router.get("/informes/morosos.csv")
def archivo_morosos_csv(
    estado: str | None = Query(default=None, max_length=30),
    id_lugar: int | None = Query(default=None, ge=1),
    min_meses_vencidos: int | None = Query(default=None, ge=0, le=600),
    sesion: SesionActual = Depends(EXPORTAR),
    db: Session = Depends(get_db),
) -> Response:
    """CU-04 paso 5: reporte de cobro completo con los filtros aplicados."""
    assert sesion.junta_id is not None
    contenido = servicio.csv_morosos(
        db,
        sesion.junta_id,
        estado=estado,
        id_lugar=id_lugar,
        min_meses_vencidos=min_meses_vencidos,
    )
    return Response(
        content=contenido,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="morosos.csv"'},
    )
