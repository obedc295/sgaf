"""Verificación pública de recibos por código (D-086).

Flujo real contra PostgreSQL: cobra, revisa el código generado, consulta el
endpoint **sin autenticación** y comprueba que la respuesta coincide con lo
impreso en el papel sin exponer identidad ni teléfono.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.main import app
from app.models import Recibo, Rol, Usuario, UsuarioJunta

HOY = "2026-12-15"
ANIO, MES = 2026, 10


def _sufijo() -> str:
    return uuid4().hex[:10]


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _crear_usuario(engine: Engine, *, nombre: str, rol: str, junta_id: int) -> None:
    with Session(engine) as db:
        usuario = Usuario(
            nombre_usuario=nombre, password_hash=hash_password("clave_123"), activo=True
        )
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


def _sesion(cliente: TestClient, engine: Engine, ids: dict[str, int]) -> dict[str, str]:
    """ADMIN_JUNTA (tiene todos los permisos) entra y activa la junta."""
    nombre = f"ver_{_sufijo()}"
    _crear_usuario(engine, nombre=nombre, rol="ADMIN_JUNTA", junta_id=ids["junta_id"])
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


def _cobrar(cliente: TestClient, engine: Engine, ids: dict[str, int]) -> tuple[dict, dict]:
    """Cobra dos mensualidades y devuelve (resultado del cobro, headers)."""
    headers = _sesion(cliente, engine, ids)

    tarifa = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Tarifa {_sufijo()}",
            "cargo_base": "100.00",
            "valor_x_persona": "10.00",
            "vigente_desde": "2026-01-01",
        },
        headers=headers,
    )
    assert tarifa.status_code == 201, tarifa.text

    alta = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": f"Titular {_sufijo()}",
            "identidad": f"08{_sufijo()}",
            "num_personas": 3,
            "id_lugar": ids["id_lugar"],
            "costo_conexion": "1500.00",
            "fecha_instalacion": "2026-01-15",
        },
        headers=headers,
    )
    assert alta.status_code == 201, alta.text
    id_pegue = alta.json()["conexiones"][0]["id_pegue"]

    generadas = cliente.post(
        "/api/v1/mensualidades/generar", json={"anio": ANIO, "mes": MES}, headers=headers
    )
    assert generadas.status_code == 201, generadas.text

    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    )
    assert pendientes.status_code == 200, pendientes.text
    periodo = next(p for p in pendientes.json()["pendientes"] if p["anio"] == ANIO)

    cobro = cliente.post(
        "/api/v1/cobros",
        json={
            "id_pegue": id_pegue,
            "mensualidades": [periodo["id_mensualidad"]],
            "adelantados": 0,
            "nombre_pagador": "Maria Lopez",
            "fecha": HOY,
        },
        headers=headers,
    )
    assert cobro.status_code == 201, cobro.text
    return cobro.json(), headers


def _codigo_de_recibo(
    engine: Engine, *, id_recibo: int | None = None, id_ingreso: int | None = None
) -> str:
    """Código guardado en BD (el listado interno lo expone)."""
    with Session(engine) as db:
        consulta = select(Recibo)
        if id_recibo is not None:
            consulta = consulta.where(Recibo.id_recibo == id_recibo)
        else:
            consulta = consulta.where(Recibo.id_ingreso == id_ingreso)
        fila = db.scalar(consulta)
        assert fila is not None
        assert fila.codigo_verificacion
        return fila.codigo_verificacion


def test_cobro_genera_codigo_y_la_verificacion_publica_devuelve_lo_impreso(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    resultado, headers = _cobrar(cliente, engine, ids_junta_a)
    recibo = resultado["recibo"]

    # El listado interno expone el código para armar el enlace de verificación / WhatsApp.
    assert recibo["codigo_verificacion"]
    codigo = _codigo_de_recibo(engine, id_recibo=recibo["id_recibo"])
    assert len(codigo) == 16  # secrets.token_urlsafe(12)

    # Endpoint público: sin Authorization ni junta activa.
    respuesta = cliente.get(f"/api/v1/verificar/{codigo}")
    assert respuesta.status_code == 200, respuesta.text
    datos = respuesta.json()
    assert datos["estado"] == "VIGENTE"
    assert datos["numero"] == recibo["numero"]
    assert datos["fecha_emision"] == HOY
    assert datos["monto"] == str(resultado["ingreso"]["monto"])
    assert datos["concepto"] == "Tarifa mensual"
    assert datos["nombre_pagador"] == "Maria Lopez"
    assert datos["nombre_titular"] is not None
    assert len(datos["mensualidades"]) == 1

    # Nunca identidad ni teléfono (privacidad del enlace público).
    assert "identidad" not in datos
    assert "telefono" not in datos
    assert "id_recibo" not in datos

    # El PDF descargado lleva el QR incrustado (D-086).
    archivo = cliente.get(f"/api/v1/recibos/{recibo['id_recibo']}/archivo", headers=headers)
    assert archivo.status_code == 200, archivo.text
    assert archivo.content.startswith(b"%PDF")
    assert b"/Subtype /Image" in archivo.content


def test_verificacion_devuelve_anulado_tras_anular_el_ingreso(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    resultado, headers = _cobrar(cliente, engine, ids_junta_a)
    id_ingreso = resultado["ingreso"]["id_ingreso"]
    codigo = _codigo_de_recibo(engine, id_ingreso=id_ingreso)

    anulado = cliente.post(
        f"/api/v1/ingresos/{id_ingreso}/anular",
        json={"motivo": "Cobro registrado por error."},
        headers=headers,
    )
    assert anulado.status_code == 200, anulado.text

    respuesta = cliente.get(f"/api/v1/verificar/{codigo}")
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["estado"] == "ANULADO"


def test_codigo_desconocido_responde_404_sin_datos(
    cliente: TestClient,
) -> None:
    respuesta = cliente.get("/api/v1/verificar/xxxxxxxxxxxxxxxx")
    assert respuesta.status_code == 404, respuesta.text
    assert respuesta.json() == {"detail": "Recibo no encontrado."}
