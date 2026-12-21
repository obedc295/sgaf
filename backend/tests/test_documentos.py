"""Pruebas del archivo documental (RF-15, Fase 11).

Corren contra PostgreSQL real con la API completa (TestClient). Cada prueba
crea su propia junta para aislar datos: los endpoints confirman, sin rollback.
Cubre alta con archivo privado, descarga, permisos y aislamiento entre juntas.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.main import app
from app.models import Junta, Lugar, Rol, Usuario, UsuarioJunta

PDF_PRUEBA = b"%PDF-1.4 contenido de prueba"


def _sufijo() -> str:
    return uuid4().hex[:10]


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _junta_propia(engine: Engine) -> dict[str, int]:
    """Junta aislada con lugar (los catálogos de tipos son globales)."""
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Docs {_sufijo()}",
            codigo=f"DOC{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion=f"Sector Docs {_sufijo()[:4]}",
            tipo_lugar="SECTOR",
        )
        db.add(lugar)
        db.flush()
        ids = {"junta_id": junta.id_junta, "id_lugar": lugar.id_lugar}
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
    """Crea un usuario del rol dado, entra y activa la junta; devuelve headers."""
    nombre = f"docs_{_sufijo()}"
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


def _tipo_documento(cliente: TestClient, headers: dict[str, str]) -> int:
    respuesta = cliente.get("/api/v1/documentos/tipos", headers=headers)
    assert respuesta.status_code == 200, respuesta.text
    tipos = respuesta.json()
    assert tipos, "El catálogo de tipos de documento está vacío."
    return int(tipos[0]["id_tipo_documento"])


def _crear_documento(
    cliente: TestClient, headers: dict[str, str], *, titulo: str = "Acta de asamblea"
) -> dict:
    respuesta = cliente.post(
        "/api/v1/documentos",
        headers=headers,
        data={
            "datos": json.dumps(
                {
                    "id_tipo_documento": _tipo_documento(cliente, headers),
                    "titulo": titulo,
                    "numero": "001",
                    "fecha_documento": "2026-05-04",
                    "descripcion": "Reunión ordinaria",
                }
            )
        },
        files={"archivo": ("acta.pdf", PDF_PRUEBA, "application/pdf")},
    )
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


# ------------------------------------------------------------------ pruebas


def test_alta_listado_y_descarga(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """RF-15: registrar un documento con archivo y volver a bajarlo."""
    headers = _sesion(cliente, engine, ids_junta_a)
    creado = _crear_documento(cliente, headers)

    assert creado["archivo"] is True
    # El nombre mostrado viene de la clave privada que construye el servidor.
    assert creado["nombre_archivo"].endswith(".pdf")
    assert creado["tipo"]

    listado = cliente.get("/api/v1/documentos", headers=headers)
    assert listado.status_code == 200, listado.text
    assert listado.json()["total"] >= 1
    assert any(f["id_documento"] == creado["id_documento"] for f in listado.json()["items"])

    descarga = cliente.get(f"/api/v1/documentos/{creado['id_documento']}/archivo", headers=headers)
    assert descarga.status_code == 200, descarga.text
    assert descarga.content == PDF_PRUEBA
    assert "attachment" in descarga.headers["content-disposition"]


def test_documentos_requieren_permiso_y_estan_aislados_por_junta(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """Sin `gestionar_documentos` → 403; de otra junta el documento es 404."""
    headers_a = _sesion(cliente, engine, ids_junta_a)
    creado = _crear_documento(cliente, headers_a)

    # Un miembro de la misma junta sin el permiso (LECTURA) no ve nada.
    headers_lectura = _sesion(cliente, engine, ids_junta_a, rol="LECTURA")
    assert cliente.get("/api/v1/documentos", headers=headers_lectura).status_code == 403
    assert (
        cliente.get(
            f"/api/v1/documentos/{creado['id_documento']}/archivo", headers=headers_lectura
        ).status_code
        == 403
    )

    # Otra junta con permiso no ve ni descarga el documento ajeno.
    headers_b = _sesion(cliente, engine, ids_junta_b)
    listado_b = cliente.get("/api/v1/documentos", headers=headers_b)
    assert listado_b.status_code == 200, listado_b.text
    assert all(f["id_documento"] != creado["id_documento"] for f in listado_b.json()["items"])
    descarga_b = cliente.get(
        f"/api/v1/documentos/{creado['id_documento']}/archivo", headers=headers_b
    )
    assert descarga_b.status_code == 404
