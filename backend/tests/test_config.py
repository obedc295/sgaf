"""Pruebas de configuración del entorno (Fase 02).

No requieren base de datos ni Docker: validan que los archivos de
configuración existen, tienen las claves esperadas y no contienen
secretos reales de producción.
"""

from __future__ import annotations

from pathlib import Path

import yaml

RAIZ = Path(__file__).resolve().parents[2]  # raíz del proyecto
CLAVES_OBLIGATORIAS_ENV = {
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_PORT",
    "DATABASE_URL",
}


def _leer_env_example() -> dict[str, str]:
    lineas = (RAIZ / ".env.example").read_text(encoding="utf-8").splitlines()
    datos: dict[str, str] = {}
    for linea in lineas:
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, valor = linea.split("=", 1)
        datos[clave.strip()] = valor.strip()
    return datos


def test_env_example_existe_con_las_claves_obligatorias() -> None:
    datos = _leer_env_example()
    faltantes = CLAVES_OBLIGATORIAS_ENV - set(datos)
    assert not faltantes, f"Faltan claves en .env.example: {sorted(faltantes)}"


def test_env_example_no_contiene_secretos_de_produccion() -> None:
    datos = _leer_env_example()
    # Valores locales por defecto; nada que parezca un secreto real.
    assert datos["POSTGRES_PASSWORD"] == "sgaf_local_dev"
    assert datos["POSTGRES_DB"] == "sgaf"
    assert datos["POSTGRES_USER"] == "sgaf"
    assert datos["DATABASE_URL"].startswith("postgresql+psycopg://")


def test_env_example_y_database_url_coinciden() -> None:
    datos = _leer_env_example()
    url = datos["DATABASE_URL"]
    assert datos["POSTGRES_USER"] in url
    assert datos["POSTGRES_DB"] in url
    assert f":{datos['POSTGRES_PORT']}/" in url


def test_gitignore_protege_env_y_no_rastrea_documentacion_interna() -> None:
    contenido = (RAIZ / ".gitignore").read_text(encoding="utf-8")
    assert ".env" in contenido
    assert "!.env.example" in contenido
    assert "docs/" in contenido
    assert "AGENTS.md" in contenido
    assert "prompts/" in contenido


def test_compose_tiene_postgres_con_healthcheck_y_volumen() -> None:
    datos = yaml.safe_load((RAIZ / "compose.yaml").read_text(encoding="utf-8"))
    servicios = datos["services"]
    assert "postgres" in servicios
    postgres = servicios["postgres"]
    assert postgres["image"].startswith("postgres:")
    assert "healthcheck" in postgres
    assert postgres["healthcheck"]["test"], "healthcheck sin comando"
    assert "pgdata" in datos["volumes"], "falta volumen de persistencia"


def test_requirements_estan_fijados_con_version_exacta() -> None:
    for nombre in ("requirements.txt", "requirements-dev.txt"):
        lineas = (RAIZ / "backend" / nombre).read_text(encoding="utf-8").splitlines()
        deps = [
            linea.strip()
            for linea in lineas
            if linea.strip() and not linea.strip().startswith(("#", "-r"))
        ]
        assert deps, f"{nombre} sin dependencias"
        sin_fijar = [d for d in deps if "==" not in d]
        assert not sin_fijar, f"{nombre} tiene dependencias sin fijar: {sin_fijar}"
