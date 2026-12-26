"""Pruebas de la importación inicial de padrón desde CSV/Excel (Fase 11).

Cubre los criterios de `prompts/PHASE_11_DOCUMENTOS_E_IMPORTACION_EXCEL.md`:
vista previa sin escrituras, errores de fila, duplicados, confirmación
obligatoria, resultado reportado, no idempotencia, permisos y aislamiento.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import date, timedelta
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from app.core import almacenamiento
from app.core.security import hash_password
from app.main import app
from app.models import Auditoria, Junta, Lugar, Persona, Rol, Usuario, UsuarioJunta

CSV_PRUEBA = (
    "Nombre,Identidad,Sector,Personas,Fecha\n"
    "Luis Nuevo,080122222,Sector Import,3,2026-01-10\n"
    "Otra Persona,080111111,Sector Import,2,2026-01-11\n"
    "Sin Lugar,080133333,Sector Inexistente,2,2026-01-12\n"
)

MAPEO = {
    "mapeo": {
        "nombre_completo": "Nombre",
        "identidad": "Identidad",
        "lugar": "Sector",
        "num_personas": "Personas",
        "fecha_instalacion": "Fecha",
    }
}


def _sufijo() -> str:
    return uuid4().hex[:10]


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _junta_importacion(engine: Engine) -> dict[str, int]:
    """Junta propia con un lugar y una persona ya registrada (duplicado)."""
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Imp {_sufijo()}",
            codigo=f"IMP{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion="Sector Import",
            tipo_lugar="SECTOR",
        )
        persona = Persona(
            junta_id=junta.id_junta,
            nombre_completo="Otra Persona",
            identidad="080111111",
        )
        db.add_all([lugar, persona])
        db.flush()
        ids = {
            "junta_id": junta.id_junta,
            "id_lugar": lugar.id_lugar,
            "id_persona": persona.id_persona,
        }
        db.commit()
        return ids


def _crear_usuario(
    engine: Engine, *, nombre: str, rol: str, junta_id: int, password: str = "clave_123"
) -> None:
    with Session(engine) as db:
        usuario = Usuario(nombre_usuario=nombre, password_hash=hash_password(password), activo=True)
        db.add(usuario)
        db.flush()
        fila_rol = db.scalar(select(Rol).where(Rol.nombre == rol))
        assert fila_rol is not None
        db.add(
            UsuarioJunta(
                junta_id=junta_id,
                id_usuario=usuario.id_usuario,
                id_rol=fila_rol.id_rol,
                estado="ACTIVA",
                fecha_incorporacion=date(2026, 1, 1),
            )
        )
        db.commit()


def _sesion(
    cliente: TestClient,
    engine: Engine,
    ids: dict[str, int],
    *,
    rol: str = "ADMIN_JUNTA",
) -> dict[str, str]:
    nombre = f"imp_{_sufijo()}"
    _crear_usuario(engine, nombre=nombre, rol=rol, junta_id=ids["junta_id"])
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": nombre, "password": "clave_123"}
    )
    assert respuesta.status_code == 200, respuesta.text
    headers = {"Authorization": f"Bearer {respuesta.json()['token']}"}
    activada = cliente.post(
        "/api/v1/auth/junta", json={"junta_id": ids["junta_id"]}, headers=headers
    )
    assert activada.status_code == 200, activada.text
    return headers


def _post(
    cliente: TestClient,
    headers: dict[str, str],
    ruta: str,
    *,
    confirmar: bool | None = None,
) -> httpx.Response:
    data = {"mapeo": json.dumps(MAPEO)}
    if confirmar is not None:
        data["confirmar"] = "true" if confirmar else "no"
    return cliente.post(
        ruta,
        headers=headers,
        data=data,
        files={"archivo": ("padron.csv", CSV_PRUEBA.encode(), "text/csv")},
    )


def _personas(engine: Engine, junta_id: int) -> int:
    with Session(engine) as db:
        return int(
            db.scalar(select(func.count()).select_from(Persona).where(Persona.junta_id == junta_id))
            or 0
        )


# ------------------------------------------------------------------ pruebas


def test_vista_previa_valida_sin_insertar_y_exige_permiso(
    cliente: TestClient, engine: Engine
) -> None:
    """La vista previa informa filas listas/duplicadas/error y no escribe."""
    ids = _junta_importacion(engine)

    # TESORERIA no tiene `importar_datos` (semillas de la Fase 03).
    headers_sin_permiso = _sesion(cliente, engine, ids, rol="TESORERIA")
    denegada = _post(cliente, headers_sin_permiso, "/api/v1/importaciones/padron/vista-previa")
    assert denegada.status_code == 403, denegada.text

    headers = _sesion(cliente, engine, ids)
    antes = _personas(engine, ids["junta_id"])
    respuesta = _post(cliente, headers, "/api/v1/importaciones/padron/vista-previa")
    assert respuesta.status_code == 200, respuesta.text
    vista = respuesta.json()

    assert vista["filas_total"] == 3
    assert vista["listas"] == 1
    assert vista["duplicadas"] == 1
    assert vista["con_error"] == 1
    estados = {f["fila"]: f["estado"] for f in vista["filas"]}
    assert estados == {1: "lista", 2: "duplicada", 3: "error"}
    assert any("no existe en esta junta" in m for m in vista["filas"][2]["mensajes"])

    # La vista previa jamás inserta.
    assert _personas(engine, ids["junta_id"]) == antes


def test_importar_requiere_confirmacion_inserta_lo_valido_y_no_es_idempotente(
    cliente: TestClient, engine: Engine
) -> None:
    """Carga definitiva: resultado completo, registro de auditoría y re-ejecución."""
    ids = _junta_importacion(engine)
    headers = _sesion(cliente, engine, ids)

    sin_confirmar = _post(cliente, headers, "/api/v1/importaciones/padron", confirmar=False)
    assert sin_confirmar.status_code == 400, sin_confirmar.text
    assert _personas(engine, ids["junta_id"]) == 1

    respuesta = _post(cliente, headers, "/api/v1/importaciones/padron", confirmar=True)
    assert respuesta.status_code == 200, respuesta.text
    resultado = respuesta.json()

    assert resultado["filas_total"] == 3
    assert resultado["insertadas"] == 1
    assert resultado["duplicadas"] == 1
    assert resultado["con_error"] == 1
    assert _personas(engine, ids["junta_id"]) == 2  # la preexistente + Luis Nuevo

    # Quién, cuándo, archivo origen y resumen (regla de importación inicial).
    with Session(engine) as db:
        bitacora = db.scalar(
            select(Auditoria).where(
                Auditoria.junta_id == ids["junta_id"],
                Auditoria.accion == "IMPORTA_PADRON",
            )
        )
        assert bitacora is not None
        assert bitacora.datos is not None
        assert bitacora.datos["insertadas"] == 1
        assert bitacora.datos["archivo_nombre"] == "padron.csv"
        assert almacenamiento.existe(str(bitacora.datos["archivo"]))

    # Re-ejecutar el mismo archivo no duplica: todo queda como duplicado/error.
    otra = _post(cliente, headers, "/api/v1/importaciones/padron", confirmar=True)
    assert otra.status_code == 200, otra.text
    repetida = otra.json()
    assert repetida["insertadas"] == 0
    assert repetida["duplicadas"] == 2
    assert repetida["con_error"] == 1
    assert _personas(engine, ids["junta_id"]) == 2


def test_fecha_futura_cercana_hasta_31_dias_en_vista_previa_e_importacion(
    cliente: TestClient, engine: Engine
) -> None:
    """D-085: admite fechas hasta 31 días en el futuro; más allá, error."""
    ids = _junta_importacion(engine)
    headers = _sesion(cliente, engine, ids)
    hoy = date.today()
    cerca = (hoy + timedelta(days=31)).isoformat()
    lejana = (hoy + timedelta(days=32)).isoformat()
    contenido = (
        "Nombre,Identidad,Sector,Personas,Fecha\n"
        f"Futura Cercana,080911111,Sector Import,3,{cerca}\n"
        f"Futura Lejana,080922222,Sector Import,3,{lejana}\n"
    ).encode()

    previa = cliente.post(
        "/api/v1/importaciones/padron/vista-previa",
        headers=headers,
        data={"mapeo": json.dumps(MAPEO)},
        files={"archivo": ("padron.csv", contenido, "text/csv")},
    )
    assert previa.status_code == 200, previa.text
    filas = previa.json()["filas"]
    assert [f["estado"] for f in filas] == ["lista", "error"]
    assert any("31 días" in m for m in filas[1]["mensajes"])

    # El servidor revalida igual en la carga definitiva (no confía en la vista previa).
    importacion = cliente.post(
        "/api/v1/importaciones/padron",
        headers=headers,
        data={"mapeo": json.dumps(MAPEO), "confirmar": "true"},
        files={"archivo": ("padron.csv", contenido, "text/csv")},
    )
    assert importacion.status_code == 200, importacion.text
    resultado = importacion.json()
    assert resultado["insertadas"] == 1
    assert resultado["con_error"] == 1
