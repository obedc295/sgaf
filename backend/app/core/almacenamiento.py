"""Almacenamiento privado de archivos (D-021, RF-17).

Interfaz mínima con adaptador de sistema de archivos local. Las claves las
construye el servicio (nunca llegan del cliente), se guardan en PostgreSQL
(`recibos.archivo_url`) y no existe URL pública: la descarga siempre pasa
por un endpoint autenticado que verifica junta y permiso.
"""

from __future__ import annotations

import os
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]  # sgaf_junta_guadalajara/


def base() -> Path:
    """Directorio raíz de archivos (variable `ARCHIVOS_DIR` o `archivos/`)."""
    return Path(os.environ.get("ARCHIVOS_DIR") or RAIZ / "archivos")


def _ruta(clave: str) -> Path:
    partes = Path(clave)
    if partes.is_absolute() or ".." in partes.parts or not partes.parts:
        raise ValueError("Clave de archivo inválida")
    return base() / partes


def guardar(clave: str, contenido: bytes) -> str:
    """Escribe el archivo (creando directorios) y devuelve la clave."""
    destino = _ruta(clave)
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(contenido)
    return clave


def leer(clave: str) -> bytes | None:
    """Contenido del archivo o `None` si no existe."""
    ruta = _ruta(clave)
    if not ruta.is_file():
        return None
    return ruta.read_bytes()


def existe(clave: str) -> bool:
    return _ruta(clave).is_file()
