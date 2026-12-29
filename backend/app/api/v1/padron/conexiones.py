"""Rutas de conexiones: listado, detalle, edición, titulares y cortes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.deps import SesionActual, require_permiso, require_permiso_alguno
from app.schemas.conexiones import (
    AnularRegularizacionEntrada,
    CambioTitularEntrada,
    ConexionDetalleSalida,
    ConexionNuevaEntrada,
    ConexionPatchEntrada,
    CorteEntrada,
    ReconexionEntrada,
    RegularizacionHistoricaEntrada,
    RegularizacionHistoricaSalida,
)
from app.services.padron import comunes
from app.services.padron import conexiones as servicio
from app.services.padron import regularizaciones as servicio_regularizaciones

router = APIRouter(prefix="/api/v1", tags=["Padrón"])


@router.get("/conexiones")
def listar_conexiones(
    q: str | None = Query(default=None, max_length=100),
    estado: str | None = Query(default=None, max_length=30),
    id_lugar: int | None = None,
    sin_personas: bool = False,
    cortado: bool = False,
    pagina: int = Query(default=1, ge=1),
    por_pagina: int = Query(default=20, ge=1, le=100),
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> dict:
    """Conexiones de la junta con filtros; `q` busca por titular o clave."""
    assert sesion.junta_id is not None
    return servicio.listar_conexiones(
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


@router.get("/conexiones/{id_pegue}", response_model=ConexionDetalleSalida)
def ver_conexion(
    id_pegue: int,
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """Detalle: titular vigente e histórico, cortes, tareas y saldo."""
    assert sesion.junta_id is not None
    pegue = comunes.pegue_o_404(db, sesion.junta_id, id_pegue)
    return servicio.detalle_conexion(db, sesion.junta_id, pegue)


@router.post(
    "/conexiones", status_code=status.HTTP_201_CREATED, response_model=ConexionDetalleSalida
)
def crear_conexion(
    datos: ConexionNuevaEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_datos_maestros")),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """Conexión adicional para una persona ya registrada (CU-02 4a)."""
    assert sesion.junta_id is not None
    return servicio.crear_conexion(db, sesion.junta_id, sesion.id_usuario, datos)


@router.patch("/conexiones/{id_pegue}", response_model=ConexionDetalleSalida)
def modificar_conexion(
    id_pegue: int,
    datos: ConexionPatchEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_datos_maestros")),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """CU-02 2a: personas, lugar, costo o estado (con confirmación)."""
    assert sesion.junta_id is not None
    return servicio.modificar_conexion(db, sesion.junta_id, sesion.id_usuario, id_pegue, datos)


@router.post("/conexiones/{id_pegue}/titular", response_model=ConexionDetalleSalida)
def cambiar_titular(
    id_pegue: int,
    datos: CambioTitularEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_titularidades_cortes")),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """CU-02 2b: cambia el titular conservando el historial."""
    assert sesion.junta_id is not None
    return servicio.cambiar_titular(db, sesion.junta_id, sesion.id_usuario, id_pegue, datos)


@router.post("/conexiones/{id_pegue}/corte", response_model=ConexionDetalleSalida)
def registrar_corte(
    id_pegue: int,
    datos: CorteEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_titularidades_cortes")),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """CU-02 2c: registra un corte (evento con fecha y motivo)."""
    assert sesion.junta_id is not None
    return servicio.registrar_corte(db, sesion.junta_id, sesion.id_usuario, id_pegue, datos)


@router.post("/conexiones/{id_pegue}/reconexion", response_model=ConexionDetalleSalida)
def registrar_reconexion(
    id_pegue: int,
    datos: ReconexionEntrada,
    sesion: SesionActual = Depends(require_permiso("gestionar_titularidades_cortes")),
    db: Session = Depends(get_db),
) -> ConexionDetalleSalida:
    """CU-02 2c: cierra el corte abierto con la fecha de reconexión."""
    assert sesion.junta_id is not None
    return servicio.registrar_reconexion(db, sesion.junta_id, sesion.id_usuario, id_pegue, datos)


@router.get(
    "/conexiones/{id_pegue}/regularizaciones",
    response_model=list[RegularizacionHistoricaSalida],
)
def listar_regularizaciones(
    id_pegue: int,
    sesion: SesionActual = Depends(require_permiso("ver_abonados_conexiones")),
    db: Session = Depends(get_db),
) -> list[RegularizacionHistoricaSalida]:
    """Lista las regularizaciones históricas de la conexión (aisladas por junta)."""
    assert sesion.junta_id is not None
    return servicio_regularizaciones.listar_regularizaciones(db, sesion.junta_id, id_pegue)


@router.post(
    "/conexiones/{id_pegue}/regularizaciones",
    status_code=status.HTTP_201_CREATED,
    response_model=RegularizacionHistoricaSalida,
)
def crear_regularizacion(
    id_pegue: int,
    datos: RegularizacionHistoricaEntrada,
    sesion: SesionActual = Depends(
        require_permiso_alguno("registrar_cobros", "gestionar_datos_maestros")
    ),
    db: Session = Depends(get_db),
) -> RegularizacionHistoricaSalida:
    """Registra una regularización histórica sin movimiento de caja."""
    assert sesion.junta_id is not None
    return servicio_regularizaciones.crear_regularizacion(
        db, sesion.junta_id, sesion.id_usuario, id_pegue, datos
    )


@router.post(
    "/conexiones/{id_pegue}/regularizaciones/{id_regularizacion}/anular",
    response_model=RegularizacionHistoricaSalida,
)
def anular_regularizacion(
    id_pegue: int,
    id_regularizacion: int,
    datos: AnularRegularizacionEntrada,
    sesion: SesionActual = Depends(
        require_permiso_alguno("registrar_cobros", "gestionar_datos_maestros")
    ),
    db: Session = Depends(get_db),
) -> RegularizacionHistoricaSalida:
    """Anula una regularización histórica conservando el registro para auditoría."""
    assert sesion.junta_id is not None
    return servicio_regularizaciones.anular_regularizacion(
        db, sesion.junta_id, sesion.id_usuario, id_pegue, id_regularizacion, datos
    )
