"""Servicio de personas del padrón: búsqueda y edición de datos personales."""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Persona
from app.schemas.abonados import AbonadoDetalleSalida
from app.schemas.personas import PersonaListadoSalida, PersonaPatchEntrada
from app.services.padron import comunes


def listar_personas(
    db: Session, junta_id: int, q: str | None, pagina: int, por_pagina: int
) -> PersonaListadoSalida:
    """Búsqueda de personas de la junta para elegir titular o conexión extra."""
    conds = comunes.condiciones_persona(junta_id, q)
    total = db.scalar(select(func.count()).select_from(Persona).where(*conds)) or 0
    filas = (
        db.execute(
            select(Persona)
            .where(*conds)
            .order_by(Persona.nombre_completo)
            .offset((pagina - 1) * por_pagina)
            .limit(por_pagina)
        )
        .scalars()
        .all()
    )
    return PersonaListadoSalida(items=[comunes.persona_salida(p) for p in filas], total=total)


def modificar_persona(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_persona: int,
    datos: PersonaPatchEntrada,
) -> AbonadoDetalleSalida:
    """CU-02 2a (datos personales). La identidad sigue única por junta."""
    persona = comunes.persona_o_404(db, junta_id, id_persona)

    if "identidad" in datos.model_fields_set and datos.identidad:
        otra = db.scalar(
            select(Persona).where(
                Persona.junta_id == junta_id,
                Persona.identidad == datos.identidad.strip(),
                Persona.id_persona != id_persona,
            )
        )
        if otra is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "mensaje": "La identidad ya está registrada",
                    "id_persona": otra.id_persona,
                    "clave": comunes.clave(otra.id_persona),
                    "nombre_completo": otra.nombre_completo,
                },
            )

    if "nombre_completo" in datos.model_fields_set and datos.nombre_completo:
        persona.nombre_completo = datos.nombre_completo.strip()
    if "identidad" in datos.model_fields_set:
        persona.identidad = datos.identidad.strip() if datos.identidad else None
    if "telefono" in datos.model_fields_set:
        persona.telefono = datos.telefono.strip() if datos.telefono else None

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="personas",
        id_registro=persona.id_persona,
        accion="PERSONA_MODIFICADA",
        id_usuario=id_usuario,
        datos={k: v for k, v in datos.model_dump().items() if v is not None},
    )
    db.commit()

    return AbonadoDetalleSalida(
        persona=comunes.persona_salida(persona),
        conexiones=comunes.conexiones_de_persona(db, junta_id, id_persona),
    )
