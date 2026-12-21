"""Egresos y comprobantes de respaldo (CU-05, RF-09, RF-10, RNF-04).

Reglas aplicadas:
- todo egreso lleva comprobante obligatorio (RNF-04); un comprobante puede
  respaldar varios egresos (compartido, 3a/8a);
- conceptos de gasto: solo `conceptos` con `es_ingreso = False` (RF-10);
- fecha en mes abierto (R5) y nunca futura; sin borrado: la anulación
  conserva usuario, fecha y motivo (RF-14, RNF-08);
- el adjunto del comprobante vive en almacenamiento privado (D-021) con
  clave construida por el servidor; nunca hay URL pública.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import PurePosixPath

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import ColumnElement

from app.core import almacenamiento
from app.core.audit import registrar_auditoria
from app.models import ComprobanteEgreso, Concepto, Egreso, TipoComprobante, Usuario
from app.schemas.cobros import ConceptoSalida
from app.schemas.egresos import (
    AnulacionEgresoEntrada,
    AnulacionEgresoSalida,
    ArchivoComprobanteSalida,
    ComprobanteEntrada,
    ComprobanteListadoSalida,
    ComprobanteSalida,
    EgresoEntrada,
    EgresoListadoSalida,
    EgresoSalida,
    FiltroEgresos,
    TipoComprobanteSalida,
    TotalConcepto,
)
from app.services.cobros import comunes

LIMITE_ARCHIVO = 5 * 1024 * 1024  # 5 MB por adjunto
EXTENSIONES = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
TIPOS_ARCHIVO = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}


# ------------------------------------------------------------ catálogos


def tipos_comprobante(db: Session) -> list[TipoComprobanteSalida]:
    """Catálogo global de tipos (seeds: FACTURA, RECIBO_INTERNO, OTRO_COMPROBANTE)."""
    filas = db.execute(select(TipoComprobante).order_by(TipoComprobante.nombre)).scalars()
    return [
        TipoComprobanteSalida(id_tipo_comprobante=f.id_tipo_comprobante, nombre=f.nombre)
        for f in filas
    ]


def conceptos_egreso(db: Session) -> list[ConceptoSalida]:
    """Conceptos de gasto activos (RF-10; excluye los de ingreso)."""
    filas = db.execute(
        select(Concepto)
        .where(Concepto.es_ingreso.is_(False), Concepto.activo.is_(True))
        .order_by(Concepto.nombre)
    ).scalars()
    return [ConceptoSalida(id_concepto=c.id_concepto, nombre=c.nombre) for c in filas]


def _concepto_egreso(db: Session, id_concepto: int) -> Concepto:
    concepto = db.get(Concepto, id_concepto)
    if concepto is None or not concepto.activo:
        raise HTTPException(status_code=400, detail="Concepto de gasto no encontrado o inactivo.")
    if concepto.es_ingreso:
        raise HTTPException(
            status_code=400,
            detail="Ese concepto es de ingreso; elija un tipo de gasto (RF-10).",
        )
    return concepto


# ---------------------------------------------------------- comprobantes


def comprobante_o_404(db: Session, junta_id: int, id_comprobante: int) -> ComprobanteEgreso:
    """Comprobante de la junta activa; 404 si no existe o es de otra junta."""
    comprobante = db.get(ComprobanteEgreso, id_comprobante)
    if comprobante is None or comprobante.junta_id != junta_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Comprobante no encontrado."
        )
    return comprobante


def _comprobante_salida(db: Session, c: ComprobanteEgreso) -> ComprobanteSalida:
    tipo = db.get(TipoComprobante, c.id_tipo_comprobante)
    return ComprobanteSalida(
        id_comprobante=c.id_comprobante,
        id_tipo_comprobante=c.id_tipo_comprobante,
        tipo=tipo.nombre if tipo else "",
        numero_documento=c.numero_documento,
        proveedor=c.proveedor,
        fecha=c.fecha,
        archivo=c.archivo_url is not None and almacenamiento.existe(c.archivo_url),
        creado_en=c.creado_en,
        creado_por=c.creado_por,
    )


def _nuevo_comprobante(
    db: Session, junta_id: int, id_usuario: int, datos: ComprobanteEntrada
) -> ComprobanteEgreso:
    """Valida y agrega el comprobante a la transacción (sin confirmar)."""
    tipo = db.get(TipoComprobante, datos.id_tipo_comprobante)
    if tipo is None:
        raise HTTPException(status_code=400, detail="Tipo de comprobante no encontrado.")
    if datos.fecha > date.today():
        raise HTTPException(status_code=400, detail="La fecha del comprobante no puede ser futura.")
    # R5: no se registra un comprobante de un mes ya cerrado.
    comunes.mes_abierto(db, junta_id, datos.fecha)

    fila = ComprobanteEgreso(
        junta_id=junta_id,
        id_tipo_comprobante=datos.id_tipo_comprobante,
        numero_documento=datos.numero_documento.strip() if datos.numero_documento else None,
        proveedor=datos.proveedor.strip() if datos.proveedor else None,
        fecha=datos.fecha,
        creado_por=id_usuario,
    )
    db.add(fila)
    db.flush()
    return fila


def crear_comprobante(
    db: Session, junta_id: int, id_usuario: int, datos: ComprobanteEntrada
) -> ComprobanteSalida:
    """CU-05 paso 3: registra el comprobante de respaldo (RNF-04)."""
    fila = _nuevo_comprobante(db, junta_id, id_usuario, datos)
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="comprobantes_egreso",
        id_registro=fila.id_comprobante,
        accion="CREA_COMPROBANTE",
        id_usuario=id_usuario,
        datos={
            "fecha": datos.fecha.isoformat(),
            "numero_documento": datos.numero_documento,
            "proveedor": datos.proveedor,
        },
    )
    db.commit()
    return _comprobante_salida(db, fila)


def listar_comprobantes(
    db: Session, junta_id: int, *, q: str | None, pagina: int, por_pagina: int
) -> ComprobanteListadoSalida:
    """Comprobantes de la junta (para reutilizar uno existente, 3a/8a)."""
    conds = [ComprobanteEgreso.junta_id == junta_id]
    if q:
        texto = f"%{q.strip()}%"
        conds.append(
            or_(
                ComprobanteEgreso.proveedor.ilike(texto),
                ComprobanteEgreso.numero_documento.ilike(texto),
            )
        )
    total = int(db.scalar(select(func.count()).select_from(ComprobanteEgreso).where(*conds)) or 0)
    filas = (
        db.execute(
            select(ComprobanteEgreso)
            .where(*conds)
            .order_by(ComprobanteEgreso.fecha.desc(), ComprobanteEgreso.id_comprobante.desc())
            .offset((pagina - 1) * por_pagina)
            .limit(por_pagina)
        )
        .scalars()
        .all()
    )
    return ComprobanteListadoSalida(items=[_comprobante_salida(db, f) for f in filas], total=total)


def clave_adjunto(junta_id: int, id_comprobante: int, extension: str) -> str:
    """Clave interna del adjunto (nunca la elige el cliente; D-021)."""
    return f"juntas/{junta_id}/comprobantes/{id_comprobante:06d}{extension}"


def guardar_archivo(
    db: Session,
    junta_id: int,
    id_usuario: int,
    id_comprobante: int,
    nombre_archivo: str,
    contenido: bytes,
    content_type: str | None,
) -> ArchivoComprobanteSalida:
    """Adjunta la foto o archivo digital del comprobante (CU-05 paso 3)."""
    comprobante = comprobante_o_404(db, junta_id, id_comprobante)
    # R5: no se modifica un comprobante de un mes ya cerrado.
    comunes.mes_abierto(db, junta_id, comprobante.fecha)

    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo adjunto está vacío.")
    if len(contenido) > LIMITE_ARCHIVO:
        raise HTTPException(
            status_code=400,
            detail="El archivo excede el límite de 5 MB. Adjunte una imagen o PDF más ligero.",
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

    clave = clave_adjunto(junta_id, id_comprobante, extension)
    almacenamiento.guardar(clave, contenido)
    comprobante.archivo_url = clave
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="comprobantes_egreso",
        id_registro=comprobante.id_comprobante,
        accion="ADJUNTAR_COMPROBANTE",
        id_usuario=id_usuario,
        datos={"archivo": clave},
    )
    db.commit()

    return ArchivoComprobanteSalida(
        id_comprobante=comprobante.id_comprobante,
        archivo=True,
        nombre_archivo=f"comprobante-{id_comprobante}{extension}",
    )


def abrir_archivo(db: Session, junta_id: int, id_comprobante: int) -> tuple[bytes, str]:
    """Descarga el adjunto del comprobante (privado, verifica junta)."""
    comprobante = comprobante_o_404(db, junta_id, id_comprobante)
    if comprobante.archivo_url is None:
        raise HTTPException(status_code=404, detail="Este comprobante no tiene archivo adjunto.")
    contenido = almacenamiento.leer(comprobante.archivo_url)
    if contenido is None:
        raise HTTPException(status_code=404, detail="El archivo adjunto no está disponible.")
    return contenido, PurePosixPath(comprobante.archivo_url).name


# ---------------------------------------------------------------- egresos


def _egreso_salida(db: Session, e: Egreso) -> EgresoSalida:
    concepto = db.get(Concepto, e.id_concepto)
    comprobante = comprobante_o_404(db, e.junta_id, e.id_comprobante)
    autorizador = db.get(Usuario, e.autorizado_por)
    return EgresoSalida(
        id_egreso=e.id_egreso,
        id_concepto=e.id_concepto,
        concepto=concepto.nombre if concepto else "",
        id_comprobante=e.id_comprobante,
        comprobante=_comprobante_salida(db, comprobante),
        monto=e.monto,
        fecha=e.fecha,
        descripcion=e.descripcion,
        beneficiario=e.beneficiario,
        autorizado_por=e.autorizado_por,
        autorizado_por_nombre=autorizador.nombre_usuario if autorizador else None,
        creado_en=e.creado_en,
        creado_por=e.creado_por,
        anulado_en=e.anulado_en,
        anulado_por=e.anulado_por,
        motivo_anulacion=e.motivo_anulacion,
        vigente=e.anulado_en is None,
    )


def _unir_comprobante() -> ColumnElement[bool]:
    return (ComprobanteEgreso.id_comprobante == Egreso.id_comprobante) & (
        ComprobanteEgreso.junta_id == Egreso.junta_id
    )


def crear_egreso(db: Session, junta_id: int, id_usuario: int, datos: EgresoEntrada) -> EgresoSalida:
    """CU-05 pasos 3–6: registra comprobante (si hace falta) y egreso."""
    concepto = _concepto_egreso(db, datos.id_concepto)

    if (datos.id_comprobante is None) == (datos.comprobante is None):
        raise HTTPException(
            status_code=400,
            detail=(
                "Indique un comprobante existente (id_comprobante) o registre uno nuevo "
                "(comprobante): exactamente uno de los dos."
            ),
        )

    if datos.id_comprobante is not None:
        comprobante = comprobante_o_404(db, junta_id, datos.id_comprobante)
    else:
        assert datos.comprobante is not None
        comprobante = _nuevo_comprobante(db, junta_id, id_usuario, datos.comprobante)
        registrar_auditoria(
            db,
            junta_id=junta_id,
            tabla="comprobantes_egreso",
            id_registro=comprobante.id_comprobante,
            accion="CREA_COMPROBANTE",
            id_usuario=id_usuario,
            datos={
                "fecha": datos.comprobante.fecha.isoformat(),
                "numero_documento": datos.comprobante.numero_documento,
                "proveedor": datos.comprobante.proveedor,
                "origen": "egreso",
            },
        )

    if datos.fecha > date.today():
        raise HTTPException(status_code=400, detail="La fecha del egreso no puede ser futura.")
    # R5: no se registra un egreso de un mes ya cerrado.
    comunes.mes_abierto(db, junta_id, datos.fecha)

    fila = Egreso(
        junta_id=junta_id,
        id_concepto=concepto.id_concepto,
        id_comprobante=comprobante.id_comprobante,
        monto=datos.monto,
        fecha=datos.fecha,
        descripcion=datos.descripcion.strip(),
        beneficiario=datos.beneficiario.strip() if datos.beneficiario else None,
        # Sin flujo de aprobación (D-056): quien registra autoriza.
        autorizado_por=id_usuario,
        creado_por=id_usuario,
    )
    db.add(fila)
    db.flush()
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="egresos",
        id_registro=fila.id_egreso,
        accion="CREA_EGRESO",
        id_usuario=id_usuario,
        datos={
            "monto": str(datos.monto),
            "fecha": datos.fecha.isoformat(),
            "id_comprobante": comprobante.id_comprobante,
        },
    )
    db.commit()
    return _egreso_salida(db, fila)


def listar_egresos(db: Session, junta_id: int, filtros: FiltroEgresos) -> EgresoListadoSalida:
    """CU-05 2b: consulta con filtros, totales por tipo y estado de anulación."""
    conds: list[ColumnElement[bool]] = [Egreso.junta_id == junta_id]
    if filtros.fecha_desde is not None:
        conds.append(Egreso.fecha >= filtros.fecha_desde)
    if filtros.fecha_hasta is not None:
        conds.append(Egreso.fecha <= filtros.fecha_hasta)
    if filtros.id_concepto is not None:
        conds.append(Egreso.id_concepto == filtros.id_concepto)
    if filtros.id_comprobante is not None:
        conds.append(Egreso.id_comprobante == filtros.id_comprobante)
    if filtros.proveedor:
        texto = f"%{filtros.proveedor.strip()}%"
        conds.append(ComprobanteEgreso.proveedor.ilike(texto))

    base = (
        select(Egreso, Concepto, ComprobanteEgreso, Usuario)
        .join(Concepto, Concepto.id_concepto == Egreso.id_concepto)
        .join(ComprobanteEgreso, _unir_comprobante())
        .outerjoin(Usuario, Usuario.id_usuario == Egreso.autorizado_por)
        .where(*conds)
    )

    total = int(db.scalar(select(func.count()).select_from(base.subquery())) or 0)
    vigentes = db.execute(
        select(func.count(), func.coalesce(func.sum(Egreso.monto), 0))
        .select_from(Egreso)
        .join(ComprobanteEgreso, _unir_comprobante())
        .where(*conds, Egreso.anulado_en.is_(None))
    ).one()
    anulados = db.execute(
        select(func.count(), func.coalesce(func.sum(Egreso.monto), 0))
        .select_from(Egreso)
        .join(ComprobanteEgreso, _unir_comprobante())
        .where(*conds, Egreso.anulado_en.is_not(None))
    ).one()

    por_concepto = db.execute(
        select(
            Egreso.id_concepto,
            Concepto.nombre,
            func.coalesce(func.sum(Egreso.monto), 0),
            func.count(),
        )
        .select_from(Egreso)
        .join(Concepto, Concepto.id_concepto == Egreso.id_concepto)
        .join(ComprobanteEgreso, _unir_comprobante())
        .where(*conds, Egreso.anulado_en.is_(None))
        .group_by(Egreso.id_concepto, Concepto.nombre)
        .order_by(func.sum(Egreso.monto).desc())
    ).all()

    filas = db.execute(
        base.order_by(Egreso.fecha.desc(), Egreso.id_egreso.desc())
        .offset((filtros.pagina - 1) * filtros.por_pagina)
        .limit(filtros.por_pagina)
    ).all()

    return EgresoListadoSalida(
        items=[_egreso_salida(db, e) for e, _c, _k, _u in filas],
        total=total,
        total_vigentes=Decimal(vigentes[1] or 0),
        total_anulados=Decimal(anulados[1] or 0),
        totales_por_concepto=[
            TotalConcepto(
                id_concepto=id_c, concepto=nombre, monto=Decimal(monto or 0), cantidad=int(c)
            )
            for id_c, nombre, monto, c in por_concepto
        ],
    )


def anular_egreso(
    db: Session, junta_id: int, id_usuario: int, id_egreso: int, datos: AnulacionEgresoEntrada
) -> AnulacionEgresoSalida:
    """CU-05 2a: anula el egreso sin borrarlo (usuario, fecha y motivo)."""
    egreso = db.get(Egreso, id_egreso)
    if egreso is None or egreso.junta_id != junta_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Egreso no encontrado.")
    if egreso.anulado_en is not None:
        raise HTTPException(status_code=409, detail="Este egreso ya está anulado.")
    # R5: no se toca un egreso de un mes ya cerrado.
    comunes.mes_abierto(db, junta_id, egreso.fecha)

    texto = datos.motivo.strip()
    if not texto:
        raise HTTPException(status_code=400, detail="Indique el motivo de la anulación.")

    egreso.anulado_en = datetime.now(UTC)
    egreso.anulado_por = id_usuario
    egreso.motivo_anulacion = texto

    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="egresos",
        id_registro=egreso.id_egreso,
        accion="ANULAR_EGRESO",
        id_usuario=id_usuario,
        datos={"monto": str(egreso.monto), "fecha": egreso.fecha.isoformat(), "motivo": texto},
    )
    db.commit()

    assert egreso.anulado_en is not None
    return AnulacionEgresoSalida(
        id_egreso=egreso.id_egreso,
        fecha=egreso.fecha,
        monto=egreso.monto,
        anulado_en=egreso.anulado_en,
        motivo_anulacion=texto,
    )
