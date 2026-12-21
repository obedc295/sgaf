"""Lectura de archivos CSV y XLSX para la importación (Fase 11).

Acepta el archivo tal como lo entrega Excel en español: CSV con separador
`,` o `;` y codificación UTF-8 o Latin-1, y `.xlsx` con `openpyxl`. Convierte
todas las celdas a texto para que la validación de dominio sea única; los
límites evitan que un archivo enorme sature la memoria o la respuesta.
"""

from __future__ import annotations

import csv
import io
from datetime import date, datetime
from pathlib import PurePosixPath

from fastapi import HTTPException, status

MAX_ARCHIVO = 5 * 1024 * 1024  # 5 MB
MAX_FILAS = 2000  # filas de datos (sin encabezado)
MAX_COLUMNAS = 50

EXTENSIONES = {".csv", ".xlsx"}


def extension_de(nombre_archivo: str) -> str:
    """Extensión admitida (`.csv` o `.xlsx`) o error accionable."""
    extension = PurePosixPath(nombre_archivo or "").suffix.lower()
    if extension == ".xls":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato .xls no admitido: guarde el archivo como .xlsx o .csv.",
        )
    if extension not in EXTENSIONES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato no admitido: use un archivo .xlsx o .csv.",
        )
    return extension


def leer_archivo(nombre_archivo: str, contenido: bytes) -> tuple[list[str], list[list[str]]]:
    """Devuelve `(encabezados, filas)` de texto plano; sin escrituras."""
    if not contenido:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(contenido) > MAX_ARCHIVO:
        raise HTTPException(
            status_code=400,
            detail="El archivo excede el límite de 5 MB. Divida la carga en partes.",
        )
    extension = extension_de(nombre_archivo)
    if extension == ".xlsx":
        columnas, filas = _leer_xlsx(contenido)
    else:
        columnas, filas = _leer_csv(contenido)
    return columnas, filas


# ------------------------------------------------------------------- CSV


def _decodificar(contenido: bytes) -> str:
    try:
        return contenido.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Excel en español guarda CSV como Latin-1/Windows-1252.
        return contenido.decode("latin-1")


def _delimitador(muestra: str) -> str:
    primera = muestra.splitlines()[0] if muestra.splitlines() else ""
    try:
        return csv.Sniffer().sniff(muestra, delimiters=",;\t|").delimiter
    except csv.Error:
        return ";" if primera.count(";") > primera.count(",") else ","


def _leer_csv(contenido: bytes) -> tuple[list[str], list[list[str]]]:
    texto = _decodificar(contenido)
    lector = csv.reader(io.StringIO(texto), delimiter=_delimitador(texto[:4096]))
    filas_crudas = [fila for fila in lector if any(celda.strip() for celda in fila)]
    if not filas_crudas:
        raise HTTPException(status_code=400, detail="El archivo no tiene filas.")
    columnas = [celda.strip() for celda in filas_crudas[0]]
    return columnas, _recortar(filas_crudas[1:])


# ------------------------------------------------------------------ XLSX


def _texto_celda(valor: object) -> str:
    if valor is None:
        return ""
    if isinstance(valor, datetime):
        return valor.date().isoformat()
    if isinstance(valor, date):
        return valor.isoformat()
    if isinstance(valor, bool):
        return "Sí" if valor else "No"
    if isinstance(valor, float):
        return str(int(valor)) if valor.is_integer() else str(valor)
    return str(valor).strip()


def _leer_xlsx(contenido: bytes) -> tuple[list[str], list[list[str]]]:
    from openpyxl import load_workbook

    try:
        libro = load_workbook(io.BytesIO(contenido), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl lanza errores variados al abrir
        raise HTTPException(
            status_code=400,
            detail="No se pudo leer el archivo .xlsx. Verifique que sea válido.",
        ) from exc
    try:
        hoja = libro.active
        if hoja is None:
            raise HTTPException(status_code=400, detail="El archivo no tiene hojas.")
        filas_crudas: list[list[str]] = []
        for fila in hoja.iter_rows(values_only=True):
            celdas = [_texto_celda(c) for c in fila]
            if any(c.strip() for c in celdas):
                filas_crudas.append(celdas)
    finally:
        libro.close()
    if not filas_crudas:
        raise HTTPException(status_code=400, detail="El archivo no tiene filas.")
    columnas = [c.strip() for c in filas_crudas[0]]
    return columnas, _recortar(filas_crudas[1:])


# ---------------------------------------------------------------- límites


def _recortar(filas: list[list[str]]) -> list[list[str]]:
    if len(filas) > MAX_FILAS:
        detalle = f"El archivo tiene {len(filas)} filas; el máximo por importación es {MAX_FILAS}."
        raise HTTPException(status_code=400, detail=detalle)
    return [fila[:MAX_COLUMNAS] for fila in filas]
