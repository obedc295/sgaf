"""Importación inicial del padrón de abonados desde Excel/CSV (Fase 11).

Flujo en dos pasos (`docs/BUSINESS_RULES.md`):

1. `vista_previa` parsea el archivo, aplica el mapeo de columnas y valida
   cada fila **sin escribir nada** (tipos, obligatorios, lugares existentes
   y duplicados por identidad o nombre dentro de la propia junta).
2. `importar` vuelve a validar en el servidor (nunca confía en la vista
   previa) y solo inserta las filas listas, cada una en su savepoint, de
   modo que una fila fallida no arruina las demás. El resultado siempre se
   informa: insertadas + duplicadas omitidas + filas con error.

La carga no es idempotente: re-ejecutar el mismo archivo inserta 0 filas
porque todas se detectan como duplicadas. Al terminar se guarda una copia
del archivo origen en `ARCHIVOS_DIR` y un registro de auditoría con el
resumen (quién, cuándo, archivo y filas).
"""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core import almacenamiento
from app.core.audit import registrar_auditoria
from app.models import Lugar, Persona
from app.schemas.abonados import AbonadoNuevoEntrada
from app.schemas.importaciones import (
    CAMPOS_OBLIGATORIOS,
    CAMPOS_PADRON,
    ColumnasImportacion,
    FilaImportacion,
    MapeoImportacion,
    ResultadoImportacion,
    VistaPreviaImportacion,
)
from app.services.importaciones import archivos
from app.services.padron import abonados as servicio_abonados

ETIQUETAS: dict[str, str] = {
    "nombre_completo": "Nombre completo",
    "identidad": "Identidad",
    "telefono": "Teléfono",
    "num_personas": "Número de personas",
    "lugar": "Lugar o sector",
    "costo_conexion": "Costo de conexión",
    "fecha_instalacion": "Fecha de instalación",
}

# Sinónimos de encabezado que el usuario puede traer en su hoja de cálculo.
ALIASES: dict[str, tuple[str, ...]] = {
    "nombre_completo": ("nombre", "nombre_completo", "abonado", "titular", "persona"),
    "identidad": ("identidad", "dni", "numero_identidad", "num_identidad", "ident"),
    "telefono": ("telefono", "tel", "celular", "fono", "telefono_contacto"),
    "num_personas": (
        "num_personas",
        "personas",
        "numero_personas",
        "n_personas",
        "cantidad_personas",
    ),
    "lugar": ("lugar", "sector", "ubicacion", "direccion", "zona"),
    "costo_conexion": ("costo_conexion", "costo", "valor_conexion"),
    "fecha_instalacion": ("fecha_instalacion", "fecha", "fecha_conexion"),
}

FECHAS_FORMATO = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y")

# Ventana permitida para `fecha_instalacion` en el futuro (D-085): deja cargar
# fechas próximas, p. ej. 2027-01-01, sin relajar las validaciones de cobros.
LIMITE_FUTURA = timedelta(days=31)


@dataclass
class _Fila:
    """Fila analizada: la salida para la UI y la entrada si está lista."""

    salida: FilaImportacion
    entrada: AbonadoNuevoEntrada | None = None


# ------------------------------------------------------------- normalizar


def _normalizar(texto: str) -> str:
    """Clave de comparación sin acentos ni mayúsculas ni espacios sobrantes."""
    limpio = unicodedata.normalize("NFKD", texto.strip().casefold())
    return "".join(c for c in limpio if not unicodedata.combining(c))


def sugerir_mapeo(columnas: list[str]) -> dict[str, str | None]:
    """Propone campo → columna por nombre de encabezado normalizado."""
    por_normalizado = {_normalizar(c): c for c in columnas if c}
    sugerido: dict[str, str | None] = {campo: None for campo in CAMPOS_PADRON}
    for campo in CAMPOS_PADRON:
        for alias in (campo, *ALIASES[campo]):
            encontrado = por_normalizado.get(_normalizar(alias))
            if encontrado is not None:
                sugerido[campo] = encontrado
                break
    return sugerido


def _preparar(mapeo: MapeoImportacion, columnas: list[str]) -> dict[str, int]:
    """Valida el mapeo y devuelve campo → índice de columna."""
    for campo in mapeo.mapeo:
        if campo not in CAMPOS_PADRON:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Campo de importación desconocido: {campo}",
            )
    indices: dict[str, int] = {}
    for campo, columna in mapeo.mapeo.items():
        if not columna:
            continue
        if columna not in columnas:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"La columna «{columna}» no existe en el archivo.",
            )
        indices[campo] = columnas.index(columna)
    for campo in CAMPOS_OBLIGATORIOS:
        if campo not in indices:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Falta mapear la columna de {ETIQUETAS[campo].lower()}.",
            )
    return indices


# --------------------------------------------------------------- parseo


def _decimal(texto: str) -> Decimal | None:
    """Acepta `1234.5`, `1,234.5`, `1.234,5` y `1234,5` (español de Excel)."""
    limpio = texto.strip().replace(" ", "").replace("L", "").upper().replace("HNL", "")
    if not limpio:
        return None
    if "," in limpio and "." in limpio:
        limpio = (
            limpio.replace(".", "").replace(",", ".")
            if limpio.rfind(",") > limpio.rfind(".")
            else limpio.replace(",", "")
        )
    elif "," in limpio:
        partes = limpio.split(",")
        limpio = (
            limpio.replace(",", ".")
            if len(partes) == 2 and len(partes[1]) in (1, 2)
            else limpio.replace(",", "")
        )
    try:
        return Decimal(limpio)
    except InvalidOperation:
        return None


def _entero(texto: str) -> int | None:
    limpio = texto.strip().replace(" ", "")
    if not limpio.isdigit():
        return None
    return int(limpio)


def _fecha(texto: str) -> date | None:
    for formato in FECHAS_FORMATO:
        try:
            return datetime.strptime(texto.strip(), formato).date()
        except ValueError:
            continue
    return None


# ------------------------------------------------------------ validación


def _contexto_junta(db: Session, junta_id: int) -> tuple[dict[str, int], set[str], set[str]]:
    """Lugares existentes e identidades/nombres ya registrados en la junta."""
    lugares = {
        _normalizar(lugar.ubicacion): lugar.id_lugar
        for lugar in db.execute(select(Lugar).where(Lugar.junta_id == junta_id)).scalars()
    }
    identidades = {
        identidad
        for identidad in db.execute(
            select(Persona.identidad).where(
                Persona.junta_id == junta_id, Persona.identidad.is_not(None)
            )
        ).scalars()
        if identidad is not None
    }
    nombres = {
        n.strip().casefold()
        for n in db.execute(
            select(Persona.nombre_completo).where(Persona.junta_id == junta_id)
        ).scalars()
    }
    return lugares, identidades, nombres


def _analizar(
    db: Session,
    junta_id: int,
    columnas: list[str],
    filas: list[list[str]],
    mapeo: MapeoImportacion,
) -> list[_Fila]:
    """Valida todas las filas sin escribir; devuelve estado y entrada posible."""
    indices = _preparar(mapeo, columnas)
    lugares, identidades, nombres = _contexto_junta(db, junta_id)
    identidades_vistas: set[str] = set()
    nombres_vistas: set[str] = set()
    hoy = date.today()
    resultado: list[_Fila] = []

    for numero, celdas in enumerate(filas, start=1):
        datos: dict[str, str | None] = {
            campo: (celdas[indice].strip() if indice < len(celdas) else "")
            for campo, indice in indices.items()
        }
        errores: list[str] = []
        avisos: list[str] = []

        nombre = datos.get("nombre_completo", "")
        if not nombre:
            errores.append("Falta el nombre completo.")
        elif len(nombre) > 200:
            errores.append("El nombre supera 200 caracteres.")

        identidad = datos.get("identidad", "")
        if identidad and len(identidad) > 30:
            errores.append("La identidad supera 30 caracteres.")
        if identidad:
            if identidad in identidades or identidad in identidades_vistas:
                avisos.append("Identidad ya registrada en esta junta.")
            else:
                identidades_vistas.add(identidad)

        telefono = datos.get("telefono", "")
        if telefono and len(telefono) > 30:
            errores.append("El teléfono supera 30 caracteres.")

        num_personas: int | None = None
        texto_personas = datos.get("num_personas") or ""
        if texto_personas:
            num_personas = _entero(texto_personas)
            if num_personas is None or num_personas < 1:
                errores.append("Número de personas: debe ser un número entero mayor o igual a 1.")

        lugar_texto = datos.get("lugar") or ""
        id_lugar: int | None = None
        if not lugar_texto:
            errores.append("Falta el lugar de la conexión.")
        else:
            id_lugar = lugares.get(_normalizar(lugar_texto))
            if id_lugar is None:
                errores.append(
                    f"El lugar «{lugar_texto}» no existe en esta junta: créelo antes de importar."
                )

        costo = Decimal("0")
        texto_costo = datos.get("costo_conexion") or ""
        if texto_costo:
            parseado = _decimal(texto_costo)
            if parseado is None or parseado < 0:
                errores.append("Costo de conexión: debe ser un número mayor o igual a 0.")
            else:
                costo = parseado

        fecha: date | None = None
        texto_fecha = datos.get("fecha_instalacion") or ""
        if texto_fecha:
            fecha = _fecha(texto_fecha)
            if fecha is None:
                errores.append("Fecha de instalación inválida: use AAAA-MM-DD o DD/MM/AAAA.")
            elif fecha > hoy + LIMITE_FUTURA:
                # Se permite una ventana corta para cargar fechas de instalación
                # próximas (p. ej. 2027-01-01) antes de que ocurran. No se tocan
                # las validaciones de fecha futura de cobros y cortes.
                errores.append("La fecha de instalación no puede ser más de 31 días en el futuro.")

        if nombre and not errores:
            clave_nombre = nombre.strip().casefold()
            if clave_nombre in nombres or clave_nombre in nombres_vistas:
                avisos.append("Ya existe una persona con ese nombre en esta junta.")
            else:
                nombres_vistas.add(clave_nombre)

        estado = "error" if errores else ("duplicada" if avisos else "lista")
        entrada: AbonadoNuevoEntrada | None = None
        if estado == "lista" and nombre and id_lugar is not None:
            entrada = AbonadoNuevoEntrada(
                nombre_completo=nombre,
                identidad=identidad or None,
                telefono=telefono or None,
                num_personas=num_personas,
                id_lugar=id_lugar,
                costo_conexion=costo,
                fecha_instalacion=fecha,
            )

        resultado.append(
            _Fila(
                salida=FilaImportacion(
                    fila=numero,
                    estado=estado,
                    datos=datos,
                    mensajes=errores + avisos,
                ),
                entrada=entrada,
            )
        )

    return resultado


def _conteos(filas: list[_Fila]) -> tuple[int, int, int]:
    listas = sum(1 for f in filas if f.salida.estado == "lista")
    duplicadas = sum(1 for f in filas if f.salida.estado == "duplicada")
    con_error = sum(1 for f in filas if f.salida.estado == "error")
    return listas, duplicadas, con_error


# ------------------------------------------------------------ dos pasos


def columnas_archivo(archivo_nombre: str, contenido: bytes) -> ColumnasImportacion:
    """Lee los encabezados y propone el mapeo (paso 1 de la interfaz)."""
    columnas, _ = archivos.leer_archivo(archivo_nombre, contenido)
    return ColumnasImportacion(
        archivo_nombre=archivo_nombre,
        columnas=columnas,
        mapeo=sugerir_mapeo(columnas),
    )


def vista_previa(
    db: Session,
    junta_id: int,
    archivo_nombre: str,
    contenido: bytes,
    mapeo: MapeoImportacion,
) -> VistaPreviaImportacion:
    """Valida sin insertar: columnas, filas, duplicados y lugares."""
    columnas, filas = archivos.leer_archivo(archivo_nombre, contenido)
    analizadas = _analizar(db, junta_id, columnas, filas, mapeo)
    listas, duplicadas, con_error = _conteos(analizadas)
    return VistaPreviaImportacion(
        archivo_nombre=archivo_nombre,
        columnas=columnas,
        mapeo=dict(mapeo.mapeo),
        filas_total=len(filas),
        listas=listas,
        duplicadas=duplicadas,
        con_error=con_error,
        filas=[f.salida for f in analizadas],
    )


def _detalle(exc: HTTPException) -> str:
    detalle = exc.detail
    if isinstance(detalle, dict):
        return str(detalle.get("mensaje", "No se pudo insertar la fila."))
    return str(detalle)


def importar(
    db: Session,
    junta_id: int,
    id_usuario: int,
    archivo_nombre: str,
    contenido: bytes,
    mapeo: MapeoImportacion,
) -> ResultadoImportacion:
    """Carga definitiva: revalida e inserta las filas listas en una transacción."""
    columnas, filas = archivos.leer_archivo(archivo_nombre, contenido)
    if not filas:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo no tiene filas de datos.",
        )
    analizadas = _analizar(db, junta_id, columnas, filas, mapeo)

    insertadas = 0
    for fila in analizadas:
        if fila.entrada is None:
            continue
        try:
            with db.begin_nested():
                servicio_abonados.insertar_abonado(db, junta_id, id_usuario, fila.entrada)
                insertadas += 1
        except HTTPException as exc:
            fila.salida.estado = "error"
            fila.salida.mensajes = [_detalle(exc)]
        except SQLAlchemyError:
            fila.salida.estado = "error"
            fila.salida.mensajes = ["No se pudo insertar la fila por un error de base de datos."]

    _, duplicadas, con_error = _conteos(analizadas)
    extension = archivos.extension_de(archivo_nombre)
    clave = almacenamiento.guardar(
        f"juntas/{junta_id}/importaciones/{uuid4().hex}{extension}", contenido
    )
    registrar_auditoria(
        db,
        junta_id=junta_id,
        tabla="personas",
        id_registro=0,
        accion="IMPORTA_PADRON",
        id_usuario=id_usuario,
        datos={
            "archivo": clave,
            "archivo_nombre": archivo_nombre,
            "filas_total": len(filas),
            "insertadas": insertadas,
            "duplicadas": duplicadas,
            "con_error": con_error,
            "mapeo": {k: v for k, v in mapeo.mapeo.items() if v},
        },
    )
    db.commit()

    return ResultadoImportacion(
        archivo_nombre=archivo_nombre,
        archivo_origen=clave,
        filas_total=len(filas),
        insertadas=insertadas,
        duplicadas=duplicadas,
        con_error=con_error,
        filas=[f.salida for f in analizadas],
    )
