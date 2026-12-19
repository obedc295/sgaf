"""Servicio de conexiones: listado, detalle, edición, titulares y cortes (CU-02).

El corte y la reconexión son **eventos** con fecha y motivo: no cambian el
estado de la conexión (eso es la inactivación) y siempre conservan historial.
"""

from __future__ import annotations

from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Corte, Mensualidad, Pegue, Persona, TareaConexion, Titularidad
from app.schemas.conexiones import (
    CambioTitularEntrada,
    ConexionDetalleSalida,
    ConexionNuevaEntrada,
    ConexionPatchEntrada,
    CorteEntrada,
    CorteSalida,
    ReconexionEntrada,
    TareaSalida,
    TitularidadSalida,
)
from app.services.padron import comunes
from app.services.padron.lugares import lugar_o_404, resolver_lugar


def listar_conexiones(
    db: Session,
    junta_id: int,
    *,
    q: str | None,
    estado: str | None,
    id_lugar: int | None,
    sin_personas: bool,
    cortado: bool,
    pagina: int,
    por_pagina: int,
) -> dict:
    """Conexiones de la junta con filtros; `q` busca por titular o clave."""
    conds: list = [Pegue.junta_id == junta_id]
    if id_lugar is not None:
        lugar_o_404(db, junta_id, id_lugar)
        conds.append(Pegue.id_lugar == id_lugar)
    if sin_personas:
        conds.append(Pegue.num_personas.is_(None))
    if estado == "CORTADO":
        conds.append(comunes.existe_corte_abierto(junta_id, Pegue.id_pegue))
    elif estado:
        conds.append(Pegue.id_estado_pegue == comunes.id_estado(db, estado))
    if cortado:
        conds.append(comunes.existe_corte_abierto(junta_id, Pegue.id_pegue))
    if q and q.strip():
        conds.append(
            exists().where(
                and_(
                    Titularidad.id_pegue == Pegue.id_pegue,
                    Titularidad.junta_id == junta_id,
                    Titularidad.fecha_fin.is_(None),
                    Titularidad.id_persona == Persona.id_persona,
                    or_(*comunes.condiciones_persona(junta_id, q)[1:]),
                )
            )
        )

    total = db.scalar(select(func.count()).select_from(Pegue).where(*conds)) or 0

    filas = db.execute(
        select(Pegue, Titularidad)
        .join(
            Titularidad,
            and_(
                Titularidad.id_pegue == Pegue.id_pegue,
                Titularidad.junta_id == junta_id,
                Titularidad.fecha_fin.is_(None),
            ),
        )
        .where(*conds)
        .order_by(Pegue.id_pegue)
        .offset((pagina - 1) * por_pagina)
        .limit(por_pagina)
    ).all()

    items = [comunes.conexion_salida(db, pegue, tit, junta_id) for pegue, tit in filas]

    fila_totales = db.execute(
        select(
            func.count(Pegue.id_pegue),
            func.count().filter(
                Pegue.id_estado_pegue == comunes.id_estado(db, comunes.ESTADO_ACTIVO)
            ),
            func.count().filter(comunes.existe_corte_abierto(junta_id, Pegue.id_pegue)),
            func.count().filter(Pegue.num_personas.is_(None)),
        ).where(*conds)
    ).one()

    return {
        "items": items,
        "total": total,
        "totales": {
            "conexiones": int(fila_totales[0]),
            "activas": int(fila_totales[1]),
            "cortadas": int(fila_totales[2]),
            "sin_personas": int(fila_totales[3]),
        },
    }


def detalle_conexion(db: Session, junta_id: int, pegue: Pegue) -> ConexionDetalleSalida:
    """Titular vigente e histórico, cortes, tareas y saldo de la conexión."""
    titular = comunes.titular_vigente(db, junta_id, pegue.id_pegue)

    titulares = db.execute(
        select(Titularidad, Persona)
        .join(
            Persona,
            and_(
                Persona.id_persona == Titularidad.id_persona,
                Persona.junta_id == junta_id,
            ),
        )
        .where(Titularidad.junta_id == junta_id, Titularidad.id_pegue == pegue.id_pegue)
        .order_by(Titularidad.fecha_inicio.desc(), Titularidad.id_titularidad.desc())
    ).all()

    cortes = (
        db.execute(
            select(Corte)
            .where(Corte.junta_id == junta_id, Corte.id_pegue == pegue.id_pegue)
            .order_by(Corte.fecha_corte.desc())
        )
        .scalars()
        .all()
    )

    tareas = (
        db.execute(
            select(TareaConexion)
            .where(TareaConexion.junta_id == junta_id, TareaConexion.id_pegue == pegue.id_pegue)
            .order_by(TareaConexion.fecha.desc())
        )
        .scalars()
        .all()
    )

    return ConexionDetalleSalida(
        pegue=comunes.conexion_salida(db, pegue, titular, junta_id),
        titularidades=[
            TitularidadSalida(
                id_titularidad=t.id_titularidad,
                id_persona=t.id_persona,
                nombre_persona=p.nombre_completo,
                fecha_inicio=t.fecha_inicio,
                fecha_fin=t.fecha_fin,
                motivo=t.motivo,
            )
            for t, p in titulares
        ],
        cortes=[
            CorteSalida(
                id_corte=c.id_corte,
                fecha_corte=c.fecha_corte,
                motivo=c.motivo,
                fecha_reconexion=c.fecha_reconexion,
            )
            for c in cortes
        ],
        tareas=[
            TareaSalida(
                id_tarea=t.id_tarea,
                descripcion=t.descripcion,
                valor_equivalente=t.valor_equivalente,
                fecha=t.fecha,
            )
            for t in tareas
        ],
        saldo_conexion=comunes.saldo_conexion(db, junta_id, pegue),
    )


def crear_conexion(
    db: Session, junta_id: int, id_usuario: int, datos: ConexionNuevaEntrada
) -> ConexionDetalleSalida:
    """Conexión adicional para una persona ya registrada (CU-02 4a)."""
    persona = comunes.persona_o_404(db, junta_id, datos.id_persona)
    id_lugar = resolver_lugar(db, junta_id, datos.id_lugar, datos.lugar_nuevo)
    if id_lugar is None:
        # Toda conexión nace en un lugar (CU-02): sin lugar no hay alta.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Debe indicar el lugar de la conexión.",
        )

    pegue = Pegue(
        junta_id=junta_id,
        id_lugar=id_lugar,
        id_estado_pegue=comunes.id_estado(db, comunes.ESTADO_ACTIVO),
        num_personas=datos.num_personas,
        costo_conexion=datos.costo_conexion,
        fecha_instalacion=datos.fecha_instalacion,
    )
    db.add(pegue)
    db.flush()
    db.add(
        Titularidad(
            junta_id=junta_id,
            id_pegue=pegue.id_pegue,
            id_persona=persona.id_persona,
            fecha_inicio=datos.fecha_instalacion or date.today(),
            creado_por=id_usuario,
        )
    )
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="pegues",
        id_registro=pegue.id_pegue,
        accion="ALTA_CONEXION",
        id_usuario=id_usuario,
        datos={"id_persona": persona.id_persona},
    )
    db.commit()
    return detalle_conexion(db, junta_id, pegue)


def modificar_conexion(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_pegue: int,
    datos: ConexionPatchEntrada,
) -> ConexionDetalleSalida:
    """CU-02 2a: personas, lugar, costo o estado.

    Desactivar con mensualidades pendientes o corte abierto exige
    `confirmar: true` (confirmación adicional del informe).
    """
    pegue = comunes.pegue_o_404(db, junta_id, id_pegue)

    if "num_personas" in datos.model_fields_set:
        pegue.num_personas = datos.num_personas
    if "id_lugar" in datos.model_fields_set:
        if datos.id_lugar is None:
            # No se permite dejar la conexión sin lugar.
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Debe indicar el lugar de la conexión.",
            )
        lugar_o_404(db, junta_id, datos.id_lugar)
        pegue.id_lugar = datos.id_lugar

    if datos.costo_conexion is not None:
        pegue.costo_conexion = datos.costo_conexion

    if datos.estado is not None:
        id_nuevo = comunes.id_estado(db, datos.estado)
        if id_nuevo != pegue.id_estado_pegue and datos.estado == comunes.ESTADO_INACTIVO:
            motivos: list[str] = []
            if comunes.corte_abierto(db, junta_id, id_pegue) is not None:
                motivos.append("tiene un corte abierto")
            pendientes = (
                db.scalar(
                    select(func.count()).where(
                        Mensualidad.junta_id == junta_id,
                        Mensualidad.id_pegue == id_pegue,
                        Mensualidad.id_ingreso.is_(None),
                    )
                )
                or 0
            )
            if pendientes:
                motivos.append(f"tiene {pendientes} mensualidad(es) pendientes")
            if motivos and not datos.confirmar:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="La conexión "
                    + " y ".join(motivos)
                    + ". Confirme la desactivación para continuar.",
                )
        pegue.id_estado_pegue = id_nuevo

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="pegues",
        id_registro=id_pegue,
        accion="CONEXION_MODIFICADA",
        id_usuario=id_usuario,
        datos={
            k: v
            for k, v in datos.model_dump(mode="json", exclude={"confirmar"}).items()
            if v is not None
        },
    )
    db.commit()
    return detalle_conexion(db, junta_id, pegue)


def cambiar_titular(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_pegue: int,
    datos: CambioTitularEntrada,
) -> ConexionDetalleSalida:
    """CU-02 2b: cierra la titularidad vigente y abre la nueva.

    Conserva el historial completo. Rechaza si el nuevo titular ya es el
    vigente o si la fecha es anterior al inicio de la titularidad vigente.
    """
    pegue = comunes.pegue_o_404(db, junta_id, id_pegue)
    nuevo = comunes.persona_o_404(db, junta_id, datos.id_persona)
    vigente = comunes.titular_vigente(db, junta_id, id_pegue)

    if vigente is not None:
        if vigente.id_persona == nuevo.id_persona:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Esa persona ya es el titular vigente",
            )
        if datos.fecha < vigente.fecha_inicio:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="La fecha no puede ser anterior al inicio de la titularidad vigente",
            )
        vigente.fecha_fin = datos.fecha
        vigente.motivo = datos.motivo

    db.add(
        Titularidad(
            junta_id=junta_id,
            id_pegue=pegue.id_pegue,
            id_persona=nuevo.id_persona,
            fecha_inicio=datos.fecha,
            motivo=datos.motivo,
            creado_por=id_usuario,
        )
    )
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="titularidades",
        id_registro=id_pegue,
        accion="CAMBIO_TITULAR",
        id_usuario=id_usuario,
        datos={
            "anterior": vigente.id_persona if vigente else None,
            "nuevo": nuevo.id_persona,
            "fecha": datos.fecha.isoformat(),
        },
    )
    db.commit()
    return detalle_conexion(db, junta_id, pegue)


def registrar_corte(
    db: Session, junta_id: int, id_usuario: int, id_pegue: int, datos: CorteEntrada
) -> ConexionDetalleSalida:
    """CU-02 2c: registra un corte (evento con fecha y motivo).

    Rechaza si ya hay un corte abierto o si la conexión no está activa.
    """
    pegue = comunes.pegue_o_404(db, junta_id, id_pegue)

    if comunes.corte_abierto(db, junta_id, id_pegue) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La conexión ya tiene un corte abierto",
        )
    if comunes.nombre_estado(db, pegue.id_estado_pegue) != comunes.ESTADO_ACTIVO:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Solo se puede cortar una conexión activa",
        )

    db.add(
        Corte(
            junta_id=junta_id,
            id_pegue=id_pegue,
            fecha_corte=datos.fecha,
            motivo=datos.motivo,
            creado_por=id_usuario,
        )
    )
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cortes",
        id_registro=id_pegue,
        accion="CORTE_REGISTRADO",
        id_usuario=id_usuario,
        datos={"fecha": datos.fecha.isoformat()},
    )
    db.commit()
    return detalle_conexion(db, junta_id, pegue)


def registrar_reconexion(
    db: Session, junta_id: int, id_usuario: int, id_pegue: int, datos: ReconexionEntrada
) -> ConexionDetalleSalida:
    """CU-02 2c: cierra el corte abierto con la fecha de reconexión.

    La reconexión no puede ser anterior al corte. Si se cobra, el cobro
    continúa en CU-03 (Fase 07).
    """
    pegue = comunes.pegue_o_404(db, junta_id, id_pegue)
    corte = comunes.corte_abierto(db, junta_id, id_pegue)
    if corte is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La conexión no tiene un corte abierto",
        )
    if datos.fecha < corte.fecha_corte:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La reconexión no puede ser anterior al corte",
        )

    corte.fecha_reconexion = datos.fecha
    corte.reconectado_por = id_usuario
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="cortes",
        id_registro=id_pegue,
        accion="RECONEXION_REGISTRADA",
        id_usuario=id_usuario,
        datos={"fecha": datos.fecha.isoformat(), "id_corte": corte.id_corte},
    )
    db.commit()
    return detalle_conexion(db, junta_id, pegue)
