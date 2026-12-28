"""Pruebas de migraciones: desde cero, esquema completo y reversibilidad."""

from __future__ import annotations

import os
from pathlib import Path

from conftest import _alembic, _crear_base, _eliminar_base
from sqlalchemy import text
from sqlalchemy.engine import Engine

BACKEND = Path(__file__).resolve().parents[1]

# 28 tablas de negocio + alembic_version
TABLAS_ESPERADAS = {
    "auditoria",
    "cierres_mensuales",
    "comprobantes_egreso",
    "conceptos",
    "conciliaciones",
    "configuracion",
    "correlativos",
    "cortes",
    "documentos",
    "egresos",
    "estados_pegue",
    "ingresos",
    "juntas",
    "lugares",
    "mensualidades",
    "pegues",
    "permisos",
    "personas",
    "recibos",
    "roles",
    "roles_permisos",
    "sesiones",
    "tareas_conexion",
    "tarifas",
    "tipos_comprobante",
    "tipos_documento",
    "titularidades",
    "usuarios",
    "usuarios_juntas",
    "regularizaciones_historicas",
}

# Excepciones justificadas (D-025): catálogos globales, juntas y cuenta global.
# `sesiones` es infraestructura de autenticación (D-028): junta activa en
# `junta_activa_id`, sin columna `junta_id`.
SIN_JUNTA_ID = {
    "alembic_version",
    "conceptos",
    "estados_pegue",
    "juntas",
    "permisos",
    "roles",
    "roles_permisos",
    "sesiones",
    "tipos_comprobante",
    "tipos_documento",
    "usuarios",
}


def test_upgrade_desde_base_vacia_crea_el_esquema_completo(engine: Engine) -> None:
    with engine.connect() as conn:
        tablas = {
            r[0]
            for r in conn.execute(
                text(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema='public' AND table_type='BASE TABLE'"
                )
            )
        }
    assert tablas == TABLAS_ESPERADAS | {"alembic_version"}


def test_toda_tabla_de_negocio_tiene_junta_id_not_null(engine: Engine) -> None:
    with engine.connect() as conn:
        filas = conn.execute(
            text(
                "SELECT table_name, is_nullable FROM information_schema.columns "
                "WHERE table_schema='public' AND column_name='junta_id'"
            )
        ).all()
        con_junta = {t for t, _ in filas}
        assert all(n == "NO" for _, n in filas), "junta_id debe ser NOT NULL"

    con_junta |= {"juntas"}  # juntas es la dueña del tenant
    tablas_sin = TABLAS_ESPERADAS - con_junta
    assert tablas_sin == SIN_JUNTA_ID - {"alembic_version", "juntas"}, (
        f"Tablas de negocio sin junta_id (no justificadas): {tablas_sin}"
    )


def test_dinero_es_numeric_nunca_float(engine: Engine) -> None:
    columnas_dinero = {
        "tarifas.cargo_base",
        "tarifas.valor_x_persona",
        "pegues.costo_conexion",
        "tareas_conexion.valor_equivalente",
        "ingresos.monto",
        "mensualidades.monto",
        "egresos.monto",
        "cierres_mensuales.saldo_inicial",
        "cierres_mensuales.saldo_final",
        "conciliaciones.total_sistema",
        "conciliaciones.total_talonarios",
    }
    with engine.connect() as conn:
        for referencia in sorted(columnas_dinero):
            tabla, columna = referencia.split(".")
            tipo = conn.execute(
                text(
                    "SELECT data_type FROM information_schema.columns "
                    "WHERE table_name=:t AND column_name=:c"
                ),
                {"t": tabla, "c": columna},
            ).scalar()
            assert tipo == "numeric", f"{referencia} debería ser numeric, es {tipo}"


def test_migracion_es_reversible_downgrade_upgrade() -> None:
    """Roundtrip en base aislada: upgrade → downgrade → upgrade."""
    nombre = "sgaf_pytest_roundtrip"
    url = f"postgresql+psycopg://sgaf:sgaf_local_dev@localhost:5433/{nombre}"
    url_anterior = os.environ.get("DATABASE_URL")
    _crear_base(nombre)
    try:
        _alembic("upgrade", url)
        _alembic("downgrade", url)
        _alembic("upgrade", url)
        from sqlalchemy import create_engine

        eng = create_engine(url)
        with eng.connect() as conn:
            n = conn.execute(
                text(
                    "SELECT count(*) FROM information_schema.tables "
                    "WHERE table_schema='public' AND table_type='BASE TABLE'"
                )
            ).scalar()
        eng.dispose()
        assert n == len(TABLAS_ESPERADAS) + 1  # + alembic_version
    finally:
        _eliminar_base(nombre)
        if url_anterior is not None:
            os.environ["DATABASE_URL"] = url_anterior
