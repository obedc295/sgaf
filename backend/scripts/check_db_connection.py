"""Verificación de conexión a PostgreSQL (Fase 02).

Uso (con el servicio arriba y el .env creado desde .env.example):

    .venv/bin/python backend/scripts/check_db_connection.py

Sale con código 0 si conecta; 1 si falla. No imprime credenciales.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import psycopg


def _cargar_env(raiz: Path) -> None:
    """Carga variables desde .env si existen (sin sobreescribir el entorno)."""
    archivo = raiz / ".env"
    if not archivo.exists():
        return
    for linea in archivo.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, valor = linea.split("=", 1)
        os.environ.setdefault(clave.strip(), valor.strip())


def main() -> int:
    raiz = Path(__file__).resolve().parents[2]
    _cargar_env(raiz)

    dbname = os.environ.get("POSTGRES_DB", "sgaf")
    user = os.environ.get("POSTGRES_USER", "sgaf")
    password = os.environ.get("POSTGRES_PASSWORD", "sgaf_local_dev")
    host = os.environ.get("POSTGRES_HOST", "localhost")
    port = os.environ.get("POSTGRES_PORT", "5432")

    try:
        with psycopg.connect(
            dbname=dbname,
            user=user,
            password=password,
            host=host,
            port=port,
            connect_timeout=5,
        ) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT version()")
                fila_version = cur.fetchone()
                cur.execute("SELECT current_database(), current_user")
                fila_db = cur.fetchone()
    except psycopg.Error as exc:
        print(f"ERROR de conexión: {exc.__class__.__name__}")
        return 1

    servidor = "desconocido"
    if fila_version is not None:
        servidor = str(fila_version[0]).split(",")[0]
    db_actual = fila_db[0] if fila_db else dbname
    usuario = fila_db[1] if fila_db else user

    print("Conexión exitosa a PostgreSQL.")
    print(f"  Base: {db_actual} | Usuario: {usuario}")
    print(f"  Servidor: {servidor}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
