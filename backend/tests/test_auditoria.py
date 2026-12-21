"""Pruebas de la bitácora de auditoría (RNF-08, Fase 12).

Cubre los eventos que faltaban para que toda operación de escritura quede
trazada: alta de tarifa (cambia la regla de cobro), alta de egreso con su
comprobante, alta de lugar y registro de conciliación.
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
from app.models import Auditoria, EstadoPegue, Junta, Lugar, Rol, Usuario, UsuarioJunta


@pytest.fixture
def cliente(datos_base: dict[str, dict[str, int]]) -> Iterator[TestClient]:
    """Cliente con las semillas cargadas (roles y permisos del informe)."""
    with TestClient(app) as c:
        yield c


def _sufijo() -> str:
    return uuid4().hex[:10]


def _junta_propia(engine: Engine) -> dict[str, int]:
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Aud {_sufijo()}",
            codigo=f"AUD{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        estado = db.scalar(select(EstadoPegue).where(EstadoPegue.nombre == "ACTIVO"))
        assert estado is not None
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion=f"Sector Aud {_sufijo()[:4]}",
            tipo_lugar="SECTOR",
        )
        db.add(lugar)
        db.flush()
        db.commit()
        return {"junta_id": junta.id_junta, "id_lugar": lugar.id_lugar}


def _sesion(cliente: TestClient, engine: Engine, ids: dict[str, int]) -> dict[str, str]:
    """Usuario TESORERIA de la junta: login + activación; headers."""
    nombre = f"aud_{_sufijo()}"
    with Session(engine) as db:
        usuario = Usuario(nombre_usuario=nombre, password_hash=hash_password("clave_123"))
        db.add(usuario)
        db.flush()
        rol = db.scalar(select(Rol).where(Rol.nombre == "TESORERIA"))
        assert rol is not None
        db.add(
            UsuarioJunta(
                junta_id=ids["junta_id"],
                id_usuario=usuario.id_usuario,
                id_rol=rol.id_rol,
                estado="ACTIVA",
                fecha_incorporacion=date(2026, 1, 1),
            )
        )
        db.commit()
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


def _acciones(engine: Engine, junta_id: int, accion: str) -> list[Auditoria]:
    with Session(engine) as db:
        return list(
            db.scalars(
                select(Auditoria)
                .where(
                    Auditoria.junta_id == junta_id,
                    Auditoria.accion == accion,
                )
                .order_by(Auditoria.id_auditoria)
            ).all()
        )


def test_crea_tarifa_audita_y_desactiva_la_anterior(cliente: TestClient, engine: Engine) -> None:
    """La tarifa cambia la regla de cobro: debe quedar en la bitácora (RNF-08)."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)

    cuerpo = {
        "descripcion": "Tarifa inicial",
        "cargo_base": "100.00",
        "valor_x_persona": "5.00",
        "vigente_desde": "2026-01-01",
    }
    primera = cliente.post("/api/v1/tarifas", json=cuerpo, headers=headers)
    assert primera.status_code == 201, primera.text
    segunda = cliente.post(
        "/api/v1/tarifas", json={**cuerpo, "cargo_base": "120.00"}, headers=headers
    )
    assert segunda.status_code == 201, segunda.text

    filas = _acciones(engine, ids["junta_id"], "CREA_TARIFA")
    assert len(filas) == 2
    assert all(f.id_usuario is not None for f in filas)
    datos1, datos2 = filas[0].datos, filas[1].datos
    assert datos1 is not None and datos2 is not None
    assert datos1["desactivadas"] == []
    assert primera.json()["id_tarifa"] in datos2["desactivadas"]
    assert datos2["cargo_base"] == "120.00"


def test_crea_egreso_con_comprobante_audita_ambos(cliente: TestClient, engine: Engine) -> None:
    """D-056: egreso y su comprobante quedan trazados con el usuario."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)

    tipos = cliente.get("/api/v1/comprobantes/tipos", headers=headers).json()
    conceptos = cliente.get("/api/v1/egresos/conceptos", headers=headers).json()
    assert tipos and conceptos

    respuesta = cliente.post(
        "/api/v1/egresos",
        json={
            "id_concepto": conceptos[0]["id_concepto"],
            "monto": "350.50",
            "fecha": date.today().isoformat(),
            "descripcion": "Compra de material",
            "beneficiario": "Ferretería Central",
            "comprobante": {
                "id_tipo_comprobante": tipos[0]["id_tipo_comprobante"],
                "numero_documento": f"F-{_sufijo()[:6].upper()}",
                "proveedor": "Ferretería Central",
                "fecha": date.today().isoformat(),
            },
        },
        headers=headers,
    )
    assert respuesta.status_code == 201, respuesta.text
    id_egreso = respuesta.json()["id_egreso"]

    egresos = _acciones(engine, ids["junta_id"], "CREA_EGRESO")
    assert len(egresos) == 1
    assert egresos[0].id_registro == id_egreso
    assert egresos[0].id_usuario is not None
    datos_egreso = egresos[0].datos
    assert datos_egreso is not None
    assert datos_egreso["monto"] == "350.50"

    comprobantes = _acciones(engine, ids["junta_id"], "CREA_COMPROBANTE")
    assert len(comprobantes) == 1
    assert comprobantes[0].id_registro == respuesta.json()["comprobante"]["id_comprobante"]
    datos_comp = comprobantes[0].datos
    assert datos_comp is not None
    assert datos_comp["origen"] == "egreso"


def test_crea_lugar_audita_el_alta_manual(cliente: TestClient, engine: Engine) -> None:
    """El alta manual de un lugar queda en la bitácora con su usuario."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)

    respuesta = cliente.post(
        "/api/v1/lugares",
        json={"ubicacion": f"Barrio Aud {_sufijo()[:4]}", "tipo_lugar": "BARRIO"},
        headers=headers,
    )
    assert respuesta.status_code == 201, respuesta.text

    filas = _acciones(engine, ids["junta_id"], "CREA_LUGAR")
    assert len(filas) == 1
    assert filas[0].id_registro == respuesta.json()["id_lugar"]
    assert filas[0].id_usuario is not None
    datos_lugar = filas[0].datos
    assert datos_lugar is not None
    assert datos_lugar["tipo_lugar"] == "BARRIO"


def test_conciliacion_se_audita_con_nombre_consistente(cliente: TestClient, engine: Engine) -> None:
    """RF-14: la conciliación usa CREA_CONCILIACION como el resto de acciones."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)

    respuesta = cliente.post(
        "/api/v1/conciliaciones",
        json={
            "fecha_desde": "2026-01-01",
            "fecha_hasta": "2026-01-31",
            "total_talonarios": "0.00",
        },
        headers=headers,
    )
    assert respuesta.status_code == 201, respuesta.text

    filas = _acciones(engine, ids["junta_id"], "CREA_CONCILIACION")
    assert len(filas) == 1
    assert filas[0].id_registro == respuesta.json()["id_conciliacion"]
    assert filas[0].id_usuario is not None
    assert _acciones(engine, ids["junta_id"], "CREA") == []
