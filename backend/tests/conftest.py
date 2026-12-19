"""Fixtures de integración: base de prueba con migraciones aplicadas.

Crea `sgaf_pytest` desde cero (upgrade head), la siembra con datos mínimos de
dos juntas y la elimina al terminar. Cada test corre dentro de una transacción
que se revierte, sin ensuciar la base entre pruebas.
"""

from __future__ import annotations

import os
import sys
import tempfile
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session

BACKEND = Path(__file__).resolve().parents[1]
RAIZ = BACKEND.parent
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

BASE_TEST = "sgaf_pytest"
ADMIN_URL = "postgresql+psycopg://sgaf:sgaf_local_dev@localhost:5433/postgres"
URL_TEST = f"postgresql+psycopg://sgaf:sgaf_local_dev@localhost:5433/{BASE_TEST}"

# Fija la URL de pruebas desde el arranque: la app (motor perezoso) y las
# migraciones siempre apuntan a la base de pruebas durante pytest.
os.environ["DATABASE_URL"] = URL_TEST

# Los recibos PDF de las pruebas se guardan en un directorio temporal fuera
# del repositorio (D-021: almacenamiento privado, nunca en rutas públicas).
os.environ.setdefault("ARCHIVOS_DIR", str(Path(tempfile.gettempdir()) / "sgaf_test_archivos"))


def _crear_base(nombre: str) -> None:
    engine = create_engine(ADMIN_URL, isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{nombre}"'))
        conn.execute(text(f'CREATE DATABASE "{nombre}"'))
    engine.dispose()


def _eliminar_base(nombre: str) -> None:
    engine = create_engine(ADMIN_URL, isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{nombre}"'))
    engine.dispose()


def _alembic(operacion: str, url: str) -> None:
    os.environ["DATABASE_URL"] = url
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    if operacion == "upgrade":
        command.upgrade(cfg, "head")
    elif operacion == "downgrade":
        command.downgrade(cfg, "base")
    else:
        raise ValueError(operacion)


@pytest.fixture(scope="session")
def url_base() -> Iterator[str]:
    """Base limpia con el esquema completo al iniciar la sesión de pruebas."""
    _crear_base(BASE_TEST)
    _alembic("upgrade", URL_TEST)
    yield URL_TEST
    from app.core.db import liberar_engine

    liberar_engine()  # el motor de la app no debe retener la base
    _eliminar_base(BASE_TEST)


@pytest.fixture(scope="session")
def engine(url_base: str) -> Iterator[Engine]:
    eng = create_engine(url_base)
    yield eng
    eng.dispose()


@pytest.fixture(scope="session")
def datos_base(engine: Engine) -> dict[str, dict[str, int]]:
    """Semillas + dos juntas de prueba con usuario y membresía en cada una."""
    from datetime import date

    from sqlalchemy import select

    from app.models import Junta, Rol, Usuario, UsuarioJunta
    from scripts.seed_dev import sembrar

    with Session(engine) as sess:
        sembrar(sess)
        rol = sess.scalar(select(Rol).where(Rol.nombre == "TESORERIA"))
        assert rol is not None

        juntas: dict[str, Junta] = {}
        for codigo in ("TEST_A", "TEST_B"):
            junta = Junta(nombre=f"Junta {codigo}", codigo=codigo, estado="ACTIVA")
            sess.add(junta)
            sess.flush()
            usuario = Usuario(
                nombre_usuario=f"user_{codigo.lower()}",
                password_hash="x",
                activo=True,
            )
            sess.add(usuario)
            sess.flush()
            sess.add(
                UsuarioJunta(
                    junta_id=junta.id_junta,
                    id_usuario=usuario.id_usuario,
                    id_rol=rol.id_rol,
                    id_persona=None,
                    estado="ACTIVA",
                    fecha_incorporacion=date(2026, 1, 1),
                )
            )
            juntas[codigo] = junta
        sess.commit()

        # Datos mínimos por junta: estado de pegue (catálogo global) y una
        # persona + lugar para las pruebas de FK.
        from app.models import EstadoPegue, Lugar, Persona

        estado = sess.scalar(select(EstadoPegue).where(EstadoPegue.nombre == "ACTIVO"))
        assert estado is not None
        ids: dict[str, dict[str, int]] = {}
        for codigo, junta in juntas.items():
            persona = Persona(
                junta_id=junta.id_junta,
                nombre_completo=f"Persona {codigo}",
                identidad=f"0801{codigo}",
            )
            lugar = Lugar(
                junta_id=junta.id_junta,
                ubicacion=f"Sector {codigo}",
                tipo_lugar="SECTOR",
            )
            sess.add_all([persona, lugar])
            sess.flush()
            ids[codigo] = {
                "junta_id": junta.id_junta,
                "id_persona": persona.id_persona,
                "id_lugar": lugar.id_lugar,
                "id_estado_pegue": estado.id_estado_pegue,
            }
        sess.commit()
    return ids


@pytest.fixture
def session(engine: Engine, datos_base: dict[str, dict[str, int]]) -> Iterator[Session]:
    """Sesión con transacción revertida al final de cada test."""
    connection = engine.connect()
    trans = connection.begin()
    sess = Session(bind=connection)
    yield sess
    sess.close()
    trans.rollback()
    connection.close()


@pytest.fixture
def ids_junta_a(datos_base: dict[str, dict[str, int]]) -> dict[str, int]:
    return datos_base["TEST_A"]


@pytest.fixture
def ids_junta_b(datos_base: dict[str, dict[str, int]]) -> dict[str, int]:
    return datos_base["TEST_B"]
