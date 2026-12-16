"""Conexión a PostgreSQL: motor perezoso y fábrica de sesiones por petición.

El motor se crea en el primer uso (no al importar) para que las pruebas
puedan fijar DATABASE_URL antes de la primera petición.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

RAIZ = Path(__file__).resolve().parents[3]  # sgaf_junta_guadalajara/


def _cargar_env() -> None:
    """Carga .env del proyecto si DATABASE_URL aún no está en el entorno."""
    if "DATABASE_URL" in os.environ:
        return
    archivo = RAIZ / ".env"
    if not archivo.is_file():
        raise RuntimeError("DATABASE_URL no definida y no existe .env")
    for linea in archivo.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, valor = linea.split("=", 1)
        os.environ.setdefault(clave.strip(), valor.strip())


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    _cargar_env()
    url = os.environ["DATABASE_URL"]
    return create_engine(url, pool_pre_ping=True)


def _fabrica() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """Sesión de SQLAlchemy por petición (la cierra siempre)."""
    sesion = _fabrica()()
    try:
        yield sesion
    finally:
        sesion.close()


def liberar_engine() -> None:
    """Libera el motor (lo usan las pruebas antes de eliminar la base)."""
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()
