"""Archivo documental de la junta: actas, convenios y respaldos (RF-15).

Almacenamiento privado con clave construida por el servidor (D-021): no hay
URL pública y la descarga siempre pasa por un endpoint que verifica junta y
permiso. Los documentos no se borran (conservación de antecedentes): solo se
editan metadatos y se reemplaza el archivo, con auditoría.
"""

from __future__ import annotations

from pathlib import PurePosixPath

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core import almacenamiento
from app.core.audit import registrar_auditoria
from app.models import Documento, TipoDocumento
from app.schemas.documentos import (
    DocumentoEntrada,
    DocumentoListadoSalida,
    DocumentoSalida,
    TipoDocumentoSalida,
)

LIMITE_ARCHIVO = 5 * 1024 * 1024  # 5 MB, igual que los comprobantes (D-021)
EXTENSIONES = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
TIPOS_ARCHIVO = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}


def tipos_documento(db: Session) -> list[TipoDocumentoSalida]:
    """Catálogo global de tipos (seeds: ACTA, CONVENIO, PLANO, …)."""
    filas = db.execute(select(TipoDocumento).order_by(TipoDocumento.nombre)).scalars()
    return [
        TipoDocumentoSalida(id_tipo_documento=t.id_tipo_documento, nombre=t.nombre) for t in filas
    ]


def _tipo_o_400(db: Session, id_tipo_documento: int) -> TipoDocumento:
    tipo = db.get(TipoDocumento, id_tipo_documento)
    if tipo is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tipo de documento desconocido.",
        )
    return tipo


def documento_o_404(db: Session, junta_id: int, id_documento: int) -> Documento:
    fila = db.scalar(
        select(Documento).where(
            Documento.id_documento == id_documento, Documento.junta_id == junta_id
        )
    )
    if fila is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Documento no encontrado")
    return fila


def _nombre_archivo(archivo_url: str) -> str:
    return PurePosixPath(archivo_url).name


def documento_salida(db: Session, doc: Documento) -> DocumentoSalida:
    tipo = db.get(TipoDocumento, doc.id_tipo_documento)
    return DocumentoSalida(
        id_documento=doc.id_documento,
        id_tipo_documento=doc.id_tipo_documento,
        tipo=tipo.nombre if tipo else "",
        numero=doc.numero,
        titulo=doc.titulo,
        fecha_documento=doc.fecha_documento,
        descripcion=doc.descripcion,
        archivo=bool(doc.archivo_url),
        nombre_archivo=_nombre_archivo(doc.archivo_url) if doc.archivo_url else None,
        creado_en=doc.creado_en,
        creado_por=doc.creado_por,
    )


def listar_documentos(
    db: Session,
    junta_id: int,
    *,
    q: str | None,
    id_tipo_documento: int | None,
    pagina: int,
    por_pagina: int,
) -> DocumentoListadoSalida:
    """Documentos de la junta con búsqueda por título, número o descripción."""
    conds = [Documento.junta_id == junta_id]
    if q and q.strip():
        texto = f"%{q.strip()}%"
        conds.append(
            or_(
                Documento.titulo.ilike(texto),
                Documento.numero.ilike(texto),
                Documento.descripcion.ilike(texto),
            )
        )
    if id_tipo_documento is not None:
        conds.append(Documento.id_tipo_documento == id_tipo_documento)

    total = int(db.scalar(select(func.count()).select_from(Documento).where(*conds)) or 0)
    filas = (
        db.execute(
            select(Documento)
            .where(*conds)
            .order_by(Documento.creado_en.desc(), Documento.id_documento.desc())
            .offset((pagina - 1) * por_pagina)
            .limit(por_pagina)
        )
        .scalars()
        .all()
    )
    return DocumentoListadoSalida(items=[documento_salida(db, f) for f in filas], total=total)


def clave_documento(junta_id: int, id_documento: int, extension: str) -> str:
    """Clave interna del archivo (nunca la elige el cliente; D-021)."""
    return f"juntas/{junta_id}/documentos/{id_documento:06d}{extension}"


def _validar_archivo(nombre_archivo: str, contenido: bytes, content_type: str | None) -> str:
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo adjunto está vacío.")
    if len(contenido) > LIMITE_ARCHIVO:
        raise HTTPException(
            status_code=400,
            detail="El archivo excede el límite de 5 MB. Adjunte un archivo más ligero.",
        )
    tipo = (content_type or "").split(";")[0].strip().lower()
    extension = TIPOS_ARCHIVO.get(tipo)
    if extension is None:
        extension = PurePosixPath(nombre_archivo).suffix.lower()
        if extension not in EXTENSIONES:
            raise HTTPException(
                status_code=400,
                detail="Formato no admitido: use JPG, PNG, WEBP o PDF.",
            )
    return extension


def crear_documento(
    db: Session,
    junta_id: int,
    id_usuario: int,
    datos: DocumentoEntrada,
    nombre_archivo: str,
    contenido: bytes,
    content_type: str | None,
) -> DocumentoSalida:
    """RF-15: registra el documento con su archivo en almacenamiento privado."""
    _tipo_o_400(db, datos.id_tipo_documento)
    extension = _validar_archivo(nombre_archivo, contenido, content_type)

    doc = Documento(
        junta_id=junta_id,
        id_tipo_documento=datos.id_tipo_documento,
        numero=datos.numero.strip() if datos.numero else None,
        titulo=datos.titulo.strip(),
        fecha_documento=datos.fecha_documento,
        descripcion=datos.descripcion.strip() if datos.descripcion else None,
        archivo_url="",
        creado_por=id_usuario,
    )
    db.add(doc)
    db.flush()

    clave = almacenamiento.guardar(
        clave_documento(junta_id, doc.id_documento, extension), contenido
    )
    doc.archivo_url = clave
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="documentos",
        id_registro=doc.id_documento,
        accion="CREA_DOCUMENTO",
        id_usuario=id_usuario,
        datos={"titulo": doc.titulo, "archivo": clave},
    )
    db.commit()
    return documento_salida(db, doc)


def modificar_documento(
    db: Session, junta_id: int, id_usuario: int, id_documento: int, datos: DocumentoEntrada
) -> DocumentoSalida:
    """Edita metadatos (tipo, número, título, fecha, descripción)."""
    doc = documento_o_404(db, junta_id, id_documento)
    _tipo_o_400(db, datos.id_tipo_documento)

    antes = {
        "id_tipo_documento": doc.id_tipo_documento,
        "titulo": doc.titulo,
        "numero": doc.numero,
        "fecha_documento": doc.fecha_documento.isoformat() if doc.fecha_documento else None,
        "descripcion": doc.descripcion,
    }
    doc.id_tipo_documento = datos.id_tipo_documento
    doc.titulo = datos.titulo.strip()
    doc.numero = datos.numero.strip() if datos.numero else None
    doc.fecha_documento = datos.fecha_documento
    doc.descripcion = datos.descripcion.strip() if datos.descripcion else None
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="documentos",
        id_registro=doc.id_documento,
        accion="ACTUALIZA_DOCUMENTO",
        id_usuario=id_usuario,
        datos={"antes": antes, "titulo": doc.titulo},
    )
    db.commit()
    return documento_salida(db, doc)


def reemplazar_archivo(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_documento: int,
    nombre_archivo: str,
    contenido: bytes,
    content_type: str | None,
) -> DocumentoSalida:
    """Sustituye el archivo del documento conservando la fila y su historial."""
    doc = documento_o_404(db, junta_id, id_documento)
    extension = _validar_archivo(nombre_archivo, contenido, content_type)

    clave = almacenamiento.guardar(
        clave_documento(junta_id, doc.id_documento, extension), contenido
    )
    doc.archivo_url = clave
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="documentos",
        id_registro=doc.id_documento,
        accion="ACTUALIZA_DOCUMENTO",
        id_usuario=id_usuario,
        datos={"archivo": clave},
    )
    db.commit()
    return documento_salida(db, doc)


def abrir_documento(db: Session, junta_id: int, id_documento: int) -> tuple[bytes, str]:
    """Descarga el archivo del documento (privado, verifica junta)."""
    doc = documento_o_404(db, junta_id, id_documento)
    if not doc.archivo_url:
        raise HTTPException(status_code=404, detail="Este documento no tiene archivo adjunto.")
    contenido = almacenamiento.leer(doc.archivo_url)
    if contenido is None:
        raise HTTPException(status_code=404, detail="El archivo del documento no está disponible.")
    extension = PurePosixPath(doc.archivo_url).suffix
    base = (
        "".join(c if c.isalnum() or c in " -_" else "_" for c in doc.titulo).strip()
        or f"documento-{doc.id_documento}"
    )
    return contenido, f"{base}{extension}"
