"""Respaldo y restauración reales (RNF-06, Fase 13).

Ejecuta `backup.sh` y `restaurar.sh` de punta a punta contra la base de
pruebas y verifica que los conteos de las tablas clave coincidan entre el
origen y la base restaurada. Usa el cliente local (`pg_dump`) si existe y,
si no, el contenedor postgres vía docker compose (mismo camino que usaría
un servidor pequeño en producción).
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest
from sqlalchemy import Engine, create_engine, text

RAIZ = Path(__file__).resolve().parents[2]
SCRIPTS = RAIZ / "backend" / "scripts"

# Mismas credenciales que conftest.py (base de pruebas en el compose local).
URL_ADMIN = "postgresql+psycopg://sgaf:sgaf_local_dev@localhost:5433/postgres"
URL_DESTINO = "postgresql+psycopg://sgaf:sgaf_local_dev@localhost:5433/sgaf_restore_test"
BASE_DESTINO = "sgaf_restore_test"

TABLAS = ("juntas", "personas", "usuarios", "permisos", "recibos")

pytestmark = pytest.mark.skipif(
    shutil.which("pg_dump") is None and shutil.which("docker") is None,
    reason="sin pg_dump ni docker: no se puede respaldar en este entorno",
)


def _conteos(url: str) -> dict[str, int]:
    engine = create_engine(url)
    try:
        with engine.connect() as conn:
            return {
                tabla: int(conn.execute(text(f"SELECT count(*) FROM {tabla}")).scalar_one())
                for tabla in TABLAS
            }
    finally:
        engine.dispose()


def _eliminar_base_destino() -> None:
    engine = create_engine(URL_ADMIN, isolation_level="AUTOCOMMIT")
    try:
        with engine.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{BASE_DESTINO}"'))
    finally:
        engine.dispose()


def test_backup_y_restauracion(
    tmp_path: Path,
    url_base: str,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """El dump restaurado replica los conteos del origen (RNF-06).

    `datos_base` (conftest) crea la base, aplica migraciones y siembra
    datos reales antes de correr, para que el respaldo no sea vacío.
    """
    destino = tmp_path / "respaldo"
    env = dict(os.environ)
    # No tocar la retención real de <raíz>/backups durante la prueba.
    env["SGAF_BACKUP_RETENCION"] = "9999"

    respaldo = subprocess.run(
        ["bash", str(SCRIPTS / "backup.sh"), str(destino)],
        cwd=RAIZ,
        env=env,
        capture_output=True,
        text=True,
        timeout=180,
    )
    assert respaldo.returncode == 0, f"{respaldo.stdout}\n{respaldo.stderr}"
    assert (destino / "db.dump").stat().st_size > 0
    manifiesto = (destino / "manifiesto.txt").read_text(encoding="utf-8")
    assert "conteos:" in manifiesto
    assert "juntas:" in manifiesto

    conteos_origen = _conteos(url_base)
    assert conteos_origen["juntas"] > 0 and conteos_origen["permisos"] > 0
    _eliminar_base_destino()

    restaurar = subprocess.run(
        ["bash", str(SCRIPTS / "restaurar.sh"), str(destino), BASE_DESTINO],
        cwd=RAIZ,
        env=env,
        capture_output=True,
        text=True,
        timeout=180,
    )
    try:
        assert restaurar.returncode == 0, f"{restaurar.stdout}\n{restaurar.stderr}"
        destino_engine: Engine = create_engine(URL_DESTINO)
        try:
            with destino_engine.connect() as conn:
                conteos_destino = {
                    tabla: int(conn.execute(text(f"SELECT count(*) FROM {tabla}")).scalar_one())
                    for tabla in TABLAS
                }
        finally:
            destino_engine.dispose()
        assert conteos_destino == conteos_origen
    finally:
        _eliminar_base_destino()
