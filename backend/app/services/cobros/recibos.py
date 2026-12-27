"""Recibos: detalle, búsqueda, archivo digital y reintento (CU-03 2e, RF-07).

El número sale del correlativo por junta (reservado en la transacción del
cobro). El PDF se guarda en almacenamiento privado (D-021) con clave
interna; si el archivo falta, la consulta lo informa y el reintento lo
regenera sin tocar el registro financiero.
"""

from __future__ import annotations

import logging
import os
import secrets
from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import Select, and_, exists, func, or_, select
from sqlalchemy.orm import Session

from app.core import almacenamiento
from app.models import Concepto, Ingreso, Junta, Mensualidad, Persona, Recibo, Titularidad
from app.schemas.cobros import (
    ArchivoReciboSalida,
    PeriodoMonto,
    ReciboFila,
    ReciboListadoSalida,
    ReciboSalida,
    VerificacionReciboSalida,
)
from app.services.cobros import pdf
from app.services.cobros.comunes import nombre_mes

logger = logging.getLogger(__name__)

# Dominio público para el QR de verificación (D-086). Sobrescribir con
# SGAF_URL_PUBLICA cuando cambie el dominio; siempre sin barra final.
URL_PUBLICA_DEFECTO = "https://sgaf-agua.duckdns.org"


def nuevo_codigo_verificacion() -> str:
    """Token aleatorio del QR anti-falsificación: 16 caracteres, ~96 bits."""
    return secrets.token_urlsafe(12)


def url_publica_verificacion(codigo: str | None) -> str | None:
    """Enlace público de verificación del recibo (sin código, sin enlace)."""
    if not codigo:
        return None
    base = os.environ.get("SGAF_URL_PUBLICA", "").strip() or URL_PUBLICA_DEFECTO
    return f"{base.rstrip('/')}/verificar/{codigo}"


def clave_archivo(junta_id: int, numero: int) -> str:
    """Clave interna del PDF (nunca la elige el cliente)."""
    return f"juntas/{junta_id}/recibos/{numero:06d}.pdf"


def _archivo_disponible(url: str | None) -> bool:
    return url is not None and almacenamiento.existe(url)


def recibo_o_404(db: Session, junta_id: int, id_recibo: int) -> Recibo:
    """Recibo de la junta activa; 404 si no existe o es de otra junta."""
    recibo = db.get(Recibo, id_recibo)
    if recibo is None or recibo.junta_id != junta_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recibo no encontrado.")
    return recibo


def _ingreso(db: Session, recibo: Recibo) -> Ingreso:
    ingreso = db.get(Ingreso, recibo.id_ingreso)
    if ingreso is None or ingreso.junta_id != recibo.junta_id:
        raise HTTPException(status_code=404, detail="El recibo no tiene ingreso asociado.")
    return ingreso


def _nombre_concepto(db: Session, id_concepto: int) -> str:
    concepto = db.get(Concepto, id_concepto)
    return concepto.nombre if concepto else "—"


def mensualidades_del_ingreso(db: Session, ingreso: Ingreso) -> list[PeriodoMonto]:
    """Mensualidades cubiertas por el ingreso, de la más antigua a la reciente."""
    filas = (
        db.execute(
            select(Mensualidad)
            .where(
                Mensualidad.junta_id == ingreso.junta_id,
                Mensualidad.id_ingreso == ingreso.id_ingreso,
            )
            .order_by(Mensualidad.anio, Mensualidad.mes)
        )
        .scalars()
        .all()
    )
    return [PeriodoMonto(anio=m.anio, mes=m.mes, monto=m.monto) for m in filas]


def _datos_titular(
    db: Session, junta_id: int, id_pegue: int | None
) -> tuple[int | None, str | None, str | None]:
    """(id_persona, nombre_completo, telefono) del titular vigente de la junta."""
    if id_pegue is None:
        return None, None, None
    from app.services.padron import comunes as padron

    titular = padron.titular_vigente(db, junta_id, id_pegue)
    if titular is None:
        return None, None, None
    persona = db.get(Persona, titular.id_persona)
    if persona is None or persona.junta_id != junta_id:
        return None, None, None
    return persona.id_persona, persona.nombre_completo, persona.telefono


def a_salida(db: Session, recibo: Recibo) -> ReciboSalida:
    """Detalle del recibo con el ingreso que lo respalda."""
    ingreso = _ingreso(db, recibo)
    titular_id, titular_nombre, titular_telefono = _datos_titular(
        db, recibo.junta_id, ingreso.id_pegue
    )
    return ReciboSalida(
        id_recibo=recibo.id_recibo,
        id_ingreso=ingreso.id_ingreso,
        numero=recibo.numero,
        fecha_emision=recibo.fecha_emision,
        nombre_pagador=ingreso.nombre_pagador,
        monto=ingreso.monto,
        concepto=_nombre_concepto(db, ingreso.id_concepto),
        id_pegue=ingreso.id_pegue,
        archivo_disponible=_archivo_disponible(recibo.archivo_url),
        anulado=ingreso.anulado_en is not None,
        motivo_anulacion=ingreso.motivo_anulacion,
        mensualidades=mensualidades_del_ingreso(db, ingreso),
        codigo_verificacion=recibo.codigo_verificacion,
        titular_id_persona=titular_id,
        titular_nombre=titular_nombre,
        titular_telefono=titular_telefono,
    )


def ver_recibo(db: Session, junta_id: int, id_recibo: int) -> ReciboSalida:
    return a_salida(db, recibo_o_404(db, junta_id, id_recibo))


def verificar_recibo(db: Session, codigo: str) -> VerificacionReciboSalida:
    """Consulta pública por código (D-086), sin sesión ni permiso.

    El código es un token aleatorio de 96 bits: funciona como credencial del
    enlace (no se enumera) y por eso la búsqueda no filtra por junta. Devuelve
    solo lo impreso en el recibo para comparar el papel; nunca identidad,
    teléfono, ubicación ni saldo.
    """
    recibo = db.scalar(select(Recibo).where(Recibo.codigo_verificacion == codigo))
    if recibo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recibo no encontrado.")
    ingreso = _ingreso(db, recibo)

    nombre_titular: str | None = None
    if ingreso.id_pegue is not None:
        from app.services.padron import comunes as padron

        titular = padron.titular_vigente(db, recibo.junta_id, ingreso.id_pegue)
        if titular is not None:
            persona = db.get(Persona, titular.id_persona)
            nombre_titular = persona.nombre_completo if persona else None

    return VerificacionReciboSalida(
        estado="ANULADO" if ingreso.anulado_en is not None else "VIGENTE",
        numero=recibo.numero,
        fecha_emision=recibo.fecha_emision,
        monto=ingreso.monto,
        concepto=_nombre_concepto(db, ingreso.id_concepto),
        mensualidades=mensualidades_del_ingreso(db, ingreso),
        nombre_pagador=ingreso.nombre_pagador,
        nombre_titular=nombre_titular,
    )


def _consulta_recibos(
    db: Session, junta_id: int, q: str | None, fecha: date | None
) -> Select[Recibo]:
    """Consulta compartida de listado y conteo, con joins al ingreso."""
    conds = [Recibo.junta_id == junta_id]
    if fecha is not None:
        conds.append(Recibo.fecha_emision == fecha)
    if q and q.strip():
        texto = q.strip()
        like = f"%{texto}%"
        condiciones: list = []
        if texto.isdigit():
            condiciones.append(Recibo.numero == int(texto))
        condiciones.append(Ingreso.nombre_pagador.ilike(like))
        condiciones.append(Concepto.nombre.ilike(like))
        # Abonado: nombre del titular vigente de la conexión del ingreso.
        condiciones.append(
            exists().where(
                and_(
                    Titularidad.id_pegue == Ingreso.id_pegue,
                    Titularidad.junta_id == junta_id,
                    Titularidad.fecha_fin.is_(None),
                    Persona.id_persona == Titularidad.id_persona,
                    Persona.nombre_completo.ilike(like),
                )
            )
        )
        conds.append(or_(*condiciones))

    consulta = (
        select(Recibo)
        .join(
            Ingreso,
            and_(Ingreso.id_ingreso == Recibo.id_ingreso, Ingreso.junta_id == Recibo.junta_id),
        )
        .join(Concepto, Concepto.id_concepto == Ingreso.id_concepto)
        .where(*conds)
        .order_by(Recibo.fecha_emision.desc(), Recibo.numero.desc())
    )
    return consulta


def buscar_recibos(
    db: Session,
    junta_id: int,
    *,
    q: str | None,
    fecha: date | None,
    pagina: int,
    por_pagina: int,
) -> ReciboListadoSalida:
    """CU-03 2e: por número, pagador, abonado, concepto o fecha."""
    consulta = _consulta_recibos(db, junta_id, q, fecha)
    total = db.scalar(select(func.count()).select_from(consulta.subquery())) or 0
    filas = db.execute(consulta.offset((pagina - 1) * por_pagina).limit(por_pagina)).scalars().all()
    items: list[ReciboFila] = []
    for recibo in filas:
        ingreso = _ingreso(db, recibo)
        titular_id, titular_nombre, titular_telefono = _datos_titular(
            db, junta_id, ingreso.id_pegue
        )
        items.append(
            ReciboFila(
                id_recibo=recibo.id_recibo,
                id_ingreso=ingreso.id_ingreso,
                numero=recibo.numero,
                fecha_emision=recibo.fecha_emision,
                nombre_pagador=ingreso.nombre_pagador,
                monto=ingreso.monto,
                concepto=_nombre_concepto(db, ingreso.id_concepto),
                archivo_disponible=_archivo_disponible(recibo.archivo_url),
                anulado=ingreso.anulado_en is not None,
                motivo_anulacion=ingreso.motivo_anulacion,
                codigo_verificacion=recibo.codigo_verificacion,
                titular_id_persona=titular_id,
                titular_nombre=titular_nombre,
                titular_telefono=titular_telefono,
            )
        )
    return ReciboListadoSalida(items=items, total=total)


# --------------------------------------------------------------- archivo PDF


def archivo_disponible(db: Session, recibo: Recibo) -> bool:
    return _archivo_disponible(recibo.archivo_url)


def _datos_pdf(db: Session, recibo: Recibo) -> dict:
    ingreso = _ingreso(db, recibo)
    junta = db.get(Junta, recibo.junta_id)
    assert junta is not None
    ubicacion: str | None = None
    conexion: str | None = None
    clave_abonado: str | None = None
    nombre_titular: str | None = None
    if ingreso.id_pegue is not None:
        from app.services.padron import comunes as padron

        pegue = padron.pegue_o_404(db, recibo.junta_id, ingreso.id_pegue)
        ubicacion = padron.ubicacion(db, pegue)
        conexion = f"#{pegue.id_pegue}"
        titular = padron.titular_vigente(db, recibo.junta_id, pegue.id_pegue)
        if titular is not None:
            persona = db.get(Persona, titular.id_persona)
            if persona is not None:
                nombre_titular = persona.nombre_completo
                clave_abonado = padron.clave(persona.id_persona)

    mensualidades = mensualidades_del_ingreso(db, ingreso)
    if mensualidades:
        detalle = [
            (
                f"Tarifa mensual — {nombre_mes(m.mes)} de {m.anio}",
                m.monto,
            )
            for m in mensualidades
        ]
    else:
        detalle = [(_nombre_concepto(db, ingreso.id_concepto), ingreso.monto)]

    return {
        "nombre_junta": junta.nombre,
        "codigo_junta": junta.codigo,
        "numero": recibo.numero,
        "fecha": recibo.fecha_emision,
        "nombre_pagador": ingreso.nombre_pagador,
        "nombre_titular": nombre_titular,
        "clave_abonado": clave_abonado,
        "concepto": _nombre_concepto(db, ingreso.id_concepto),
        "detalle": detalle,
        "total": ingreso.monto,
        "lugar": ubicacion,
        "conexion": conexion,
        "codigo_verificacion": recibo.codigo_verificacion,
        "url_verificacion": url_publica_verificacion(recibo.codigo_verificacion),
    }


def generar_archivo(db: Session, recibo: Recibo) -> bool:
    """(Re)genera el PDF y lo guarda; `False` si falla (PDF pendiente).

    Nunca modifica el registro financiero: el cobro ya está confirmado.
    """
    try:
        contenido = pdf.construir_recibo(**_datos_pdf(db, recibo))
        almacenamiento.guardar(clave_archivo(recibo.junta_id, recibo.numero), contenido)
    except Exception:  # noqa: BLE001 - el fallo de archivo no debe perder el cobro
        logger.exception("No se pudo generar el PDF del recibo %s", recibo.numero)
        return False
    recibo.archivo_url = clave_archivo(recibo.junta_id, recibo.numero)
    db.commit()
    return True


def servir_archivo(db: Session, junta_id: int, id_recibo: int) -> tuple[bytes, str]:
    """Bytes y nombre de descarga; 409 si el PDF está pendiente."""
    recibo = recibo_o_404(db, junta_id, id_recibo)
    if not archivo_disponible(db, recibo):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="El PDF de este recibo está pendiente. Use el reintento de generación.",
        )
    contenido = almacenamiento.leer(recibo.archivo_url or "")
    if contenido is None:
        raise HTTPException(status_code=409, detail="El archivo del recibo no está disponible.")
    return contenido, f"recibo_{recibo.numero:06d}.pdf"


def regenerar_archivo(db: Session, junta_id: int, id_recibo: int) -> ArchivoReciboSalida:
    """Reintento explícito de generación (arquitectura: nunca perder el cobro)."""
    recibo = recibo_o_404(db, junta_id, id_recibo)
    generar_archivo(db, recibo)
    return ArchivoReciboSalida(
        id_recibo=recibo.id_recibo,
        numero=recibo.numero,
        archivo_disponible=archivo_disponible(db, recibo),
    )
