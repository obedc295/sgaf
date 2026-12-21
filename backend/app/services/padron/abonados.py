"""Servicio de abonados: listado con filtros, ficha y alta en un paso (CU-02).

El alta crea persona + conexión + titular vigente en una sola operación:
identidad repetida → 409, mismo nombre sin identidad → 409 con aviso y
`forzar_duplicado` para crear igual (CU-02 4a/4b).
"""

from __future__ import annotations

from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import ColumnElement, Select

from app.core.audit import registrar_auditoria
from app.models import Pegue, Persona, Titularidad
from app.schemas.abonados import (
    AbonadoDetalleSalida,
    AbonadoFila,
    AbonadoListadoSalida,
    AbonadoNuevoEntrada,
)
from app.services.padron import comunes
from app.services.padron.lugares import lugar_o_404, resolver_lugar


def listar_abonados(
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
) -> AbonadoListadoSalida:
    """CU-02 2d: listado con búsqueda, filtros y totales.

    `q` busca por nombre, identidad o clave (`A-00012`). Los filtros de
    conexión (`estado`, `id_lugar`, `sin_personas`, `cortado`) restringen las
    conexiones mostradas: una persona aparece si tiene al menos una que
    cumple, y su fila solo lista las que cumplen.
    """
    conds_persona = comunes.condiciones_persona(junta_id, q)
    subq_persona = select(Persona.id_persona).where(*conds_persona)

    conds_conexion: list[ColumnElement[bool]] = [Pegue.junta_id == junta_id]
    hay_filtro_conexion = False
    if id_lugar is not None:
        lugar_o_404(db, junta_id, id_lugar)
        conds_conexion.append(Pegue.id_lugar == id_lugar)
        hay_filtro_conexion = True
    if sin_personas:
        conds_conexion.append(Pegue.num_personas.is_(None))
        hay_filtro_conexion = True
    if estado == "CORTADO":
        conds_conexion.append(comunes.existe_corte_abierto(junta_id, Pegue.id_pegue))
        hay_filtro_conexion = True
    elif estado:
        conds_conexion.append(Pegue.id_estado_pegue == comunes.id_estado(db, estado))
        hay_filtro_conexion = True
    if cortado:
        conds_conexion.append(comunes.existe_corte_abierto(junta_id, Pegue.id_pegue))
        hay_filtro_conexion = True

    parejas = db.execute(
        select(Pegue, Titularidad)
        .join(
            Titularidad,
            and_(
                Titularidad.id_pegue == Pegue.id_pegue,
                Titularidad.junta_id == junta_id,
                Titularidad.fecha_fin.is_(None),
            ),
        )
        .where(*conds_conexion, Titularidad.id_persona.in_(subq_persona))
        .order_by(Titularidad.id_persona, Pegue.id_pegue)
    ).all()

    por_persona: dict[int, list[tuple[Pegue, Titularidad]]] = {}
    for pegue, tit in parejas:
        por_persona.setdefault(tit.id_persona, []).append((pegue, tit))

    consulta_personas = select(Persona).where(*conds_persona)
    if hay_filtro_conexion:
        consulta_personas = consulta_personas.where(Persona.id_persona.in_(list(por_persona)))

    total_personas = db.scalar(select(func.count()).select_from(consulta_personas.subquery())) or 0

    filas_persona = (
        db.execute(
            consulta_personas.order_by(Persona.nombre_completo)
            .offset((pagina - 1) * por_pagina)
            .limit(por_pagina)
        )
        .scalars()
        .all()
    )

    items: list[AbonadoFila] = []
    mostradas = activas = cortadas = sin_num = 0
    for persona in filas_persona:
        parejas_p = por_persona.get(persona.id_persona)
        if parejas_p is None:
            parejas_p = comunes.parejas_de_persona(db, junta_id, persona.id_persona)
        resumenes = [comunes.conexion_salida(db, p, t, junta_id) for p, t in parejas_p]
        for r in resumenes:
            mostradas += 1
            if r.estado == comunes.ESTADO_ACTIVO:
                activas += 1
            if r.cortada:
                cortadas += 1
            if r.num_personas is None:
                sin_num += 1
        items.append(AbonadoFila(persona=comunes.persona_salida(persona), conexiones=resumenes))

    if len(filas_persona) == total_personas:
        # La página contiene el conjunto completo: los totales ya son exactos.
        totales = (mostradas, activas, cortadas, sin_num)
    else:
        totales = _totales(db, junta_id, subq_persona, conds_conexion)

    return AbonadoListadoSalida(
        items=items,
        total=total_personas,
        totales={
            "personas": total_personas,
            "conexiones": totales[0],
            "activas": totales[1],
            "cortadas": totales[2],
            "sin_personas": totales[3],
        },  # type: ignore[arg-type]
    )


def _totales(
    db: Session,
    junta_id: int,
    subq_persona: Select[int],
    conds_conexion: list[ColumnElement[bool]],
) -> tuple[int, int, int, int]:
    """Totales del conjunto filtrado completo (conexiones, activas, cortadas,
    sin número de personas)."""
    id_activo = comunes.id_estado(db, comunes.ESTADO_ACTIVO)
    consulta = (
        select(
            func.count(Pegue.id_pegue),
            func.count().filter(Pegue.id_estado_pegue == id_activo),
            func.count().filter(comunes.existe_corte_abierto(junta_id, Pegue.id_pegue)),
            func.count().filter(Pegue.num_personas.is_(None)),
        )
        .select_from(Pegue)
        .join(
            Titularidad,
            and_(
                Titularidad.id_pegue == Pegue.id_pegue,
                Titularidad.junta_id == junta_id,
                Titularidad.fecha_fin.is_(None),
            ),
        )
        .where(*conds_conexion, Titularidad.id_persona.in_(subq_persona))
    )
    fila = db.execute(consulta).one()
    return int(fila[0]), int(fila[1]), int(fila[2]), int(fila[3])


def ver_abonado(db: Session, junta_id: int, id_persona: int) -> AbonadoDetalleSalida:
    """Ficha del abonado: datos personales y todas sus conexiones."""
    persona = comunes.persona_o_404(db, junta_id, id_persona)
    return AbonadoDetalleSalida(
        persona=comunes.persona_salida(persona),
        conexiones=comunes.conexiones_de_persona(db, junta_id, id_persona),
    )


def crear_abonado(
    db: Session, junta_id: int, id_usuario: int, datos: AbonadoNuevoEntrada
) -> AbonadoDetalleSalida:
    """CU-02 flujo básico 3–8: persona + conexión + titular vigente."""
    salida = insertar_abonado(db, junta_id, id_usuario, datos)
    db.commit()
    return salida


def insertar_abonado(
    db: Session, junta_id: int, id_usuario: int, datos: AbonadoNuevoEntrada
) -> AbonadoDetalleSalida:
    """Alta sin COMMIT (Fase 11): la usa la importación fila por fila.

    La transacción la confirma el llamador (el endpoint o la importación),
    que es quien decide el alcance atómico de la operación.
    """
    if datos.identidad:
        existente = db.scalar(
            select(Persona).where(
                Persona.junta_id == junta_id, Persona.identidad == datos.identidad.strip()
            )
        )
        if existente is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "mensaje": "La identidad ya está registrada",
                    "id_persona": existente.id_persona,
                    "clave": comunes.clave(existente.id_persona),
                    "nombre_completo": existente.nombre_completo,
                },
            )

    if not datos.forzar_duplicado:
        nombre_norm = datos.nombre_completo.strip().casefold()
        duplicado = db.scalar(
            select(Persona).where(
                Persona.junta_id == junta_id,
                func.lower(func.trim(Persona.nombre_completo)) == nombre_norm,
            )
        )
        if duplicado is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "mensaje": "Posible duplicado: ya existe una persona con ese nombre",
                    "id_persona": duplicado.id_persona,
                    "clave": comunes.clave(duplicado.id_persona),
                    "nombre_completo": duplicado.nombre_completo,
                },
            )

    id_lugar = resolver_lugar(db, junta_id, datos.id_lugar, datos.lugar_nuevo)
    if id_lugar is None:
        # Toda conexión nace en un lugar (CU-02): sin lugar no hay alta.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Debe indicar el lugar de la conexión.",
        )

    persona = Persona(
        junta_id=junta_id,
        nombre_completo=datos.nombre_completo.strip(),
        identidad=datos.identidad.strip() if datos.identidad else None,
        telefono=datos.telefono.strip() if datos.telefono else None,
    )
    db.add(persona)
    db.flush()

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
        tabla="personas",
        id_registro=persona.id_persona,
        accion="ALTA_ABONADO",
        id_usuario=id_usuario,
        datos={"id_pegue": pegue.id_pegue},
    )

    return AbonadoDetalleSalida(
        persona=comunes.persona_salida(persona),
        conexiones=comunes.conexiones_de_persona(db, junta_id, persona.id_persona),
    )
