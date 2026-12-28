"""Pruebas de regularizaciones históricas (aislamiento multijunta y sin caja).

Verifica:
1. Crear una regularización cubre los meses en mora/estado de cuenta sin
   alterar `fecha_instalacion`.
2. No crea registros en `ingresos` ni suma al `Control de Ingresos y Egresos`.
3. Aislamiento estricto entre juntas (GET/POST cruzados devuelven 404).
4. Validaciones básicas de rango de períodos y longitud del motivo.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.main import app
from app.models import (
    EstadoPegue,
    Ingreso,
    Junta,
    Lugar,
    Mensualidad,
    Pegue,
    Persona,
    Rol,
    Titularidad,
    Usuario,
    UsuarioJunta,
)

pytestmark = pytest.mark.usefixtures("datos_base")


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _sufijo() -> str:
    return uuid4().hex[:10]


def _junta_con_conexion(engine: Engine) -> dict[str, int]:
    """Crea una junta aislada con una conexión y un mes vencido pendiente."""
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Reg {_sufijo()}",
            codigo=f"REG{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion=f"Sector Reg {_sufijo()[:4]}",
            tipo_lugar="SECTOR",
        )
        persona = Persona(
            junta_id=junta.id_junta,
            nombre_completo=f"Titular Reg {_sufijo()}",
            identidad=f"08{_sufijo()}",
        )
        db.add_all([lugar, persona])
        estado = db.scalar(select(EstadoPegue).where(EstadoPegue.nombre == "ACTIVO"))
        assert estado is not None
        db.flush()
        pegue = Pegue(
            junta_id=junta.id_junta,
            id_lugar=lugar.id_lugar,
            id_estado_pegue=estado.id_estado_pegue,
            num_personas=2,
            costo_conexion=Decimal("0.00"),
            fecha_instalacion=date(2025, 1, 15),
        )
        db.add(pegue)
        db.flush()
        db.add(
            Titularidad(
                junta_id=junta.id_junta,
                id_pegue=pegue.id_pegue,
                id_persona=persona.id_persona,
                fecha_inicio=date(2025, 1, 15),
            )
        )
        db.add_all(
            [
                Mensualidad(
                    junta_id=junta.id_junta,
                    id_pegue=pegue.id_pegue,
                    anio=2026,
                    mes=1,
                    monto=Decimal("120.00"),
                ),
                Mensualidad(
                    junta_id=junta.id_junta,
                    id_pegue=pegue.id_pegue,
                    anio=2026,
                    mes=2,
                    monto=Decimal("120.00"),
                ),
                Mensualidad(
                    junta_id=junta.id_junta,
                    id_pegue=pegue.id_pegue,
                    anio=2026,
                    mes=3,
                    monto=Decimal("120.00"),
                ),
            ]
        )
        db.flush()
        ids = {
            "junta_id": junta.id_junta,
            "id_pegue": pegue.id_pegue,
        }
        db.commit()
        return ids


def _sesion(
    cliente: TestClient,
    engine: Engine,
    junta_id: int,
    *,
    rol: str = "TESORERIA",
) -> dict[str, str]:
    nombre = f"reg_{_sufijo()}"
    with Session(engine) as db:
        usuario = Usuario(
            nombre_usuario=nombre,
            password_hash=hash_password("clave_123"),
            activo=True,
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

    resp = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": nombre, "password": "clave_123"}
    )
    assert resp.status_code == 200, resp.text
    headers = {"Authorization": f"Bearer {resp.json()['token']}"}
    act = cliente.post("/api/v1/auth/junta", json={"junta_id": junta_id}, headers=headers)
    assert act.status_code == 200, act.text
    return headers


def test_regularizacion_cubre_mora_sin_afectar_caja(cliente: TestClient, engine: Engine) -> None:
    ids = _junta_con_conexion(engine)
    headers = _sesion(cliente, engine, ids["junta_id"])

    # Antes de regularizar: 3 meses pendientes (L 360.00).
    antes = cliente.get(
        f"/api/v1/estado-cuenta?id_pegue={ids['id_pegue']}&anio=2026", headers=headers
    )
    assert antes.status_code == 200, antes.text
    assert antes.json()["resumen"]["meses_vencidos"] == 3
    assert Decimal(antes.json()["resumen"]["adeudado_total"]) == Decimal("360.00")

    # Regularizar enero y febrero de 2026.
    creada = cliente.post(
        f"/api/v1/conexiones/{ids['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-01",
            "periodo_hasta": "2026-02",
            "referencia_documento": "REC-ANT-0099",
            "fecha_documento": "2026-02-20",
            "motivo": "Abonado presentó recibo físico de la directiva anterior.",
        },
        headers=headers,
    )
    assert creada.status_code == 201, creada.text
    assert creada.json()["periodo_desde"] == "2026-01"
    assert creada.json()["periodo_hasta"] == "2026-02"

    # Listado devuelve la regularización.
    lista = cliente.get(f"/api/v1/conexiones/{ids['id_pegue']}/regularizaciones", headers=headers)
    assert lista.status_code == 200, lista.text
    assert len(lista.json()) == 1
    assert lista.json()[0]["referencia_documento"] == "REC-ANT-0099"

    # Después de regularizar: solo queda marzo pendiente (L 120.00) y
    # fecha_instalacion no cambió.
    despues = cliente.get(
        f"/api/v1/estado-cuenta?id_pegue={ids['id_pegue']}&anio=2026", headers=headers
    )
    assert despues.status_code == 200, despues.text
    assert despues.json()["resumen"]["meses_vencidos"] == 1
    assert Decimal(despues.json()["resumen"]["adeudado_total"]) == Decimal("120.00")
    meses_por_num = {m["mes"]: m for m in despues.json()["meses"]}
    assert meses_por_num[1]["estado"] == "PAGADA"
    assert meses_por_num[2]["estado"] == "PAGADA"
    assert meses_por_num[3]["estado"] == "PENDIENTE"

    # No creó ningún ingreso en caja ni afectó `Control de Ingresos y Egresos`.
    with Session(engine) as db:
        ingresos_count = db.scalar(
            select(func.count()).select_from(Ingreso).where(Ingreso.junta_id == ids["junta_id"])
        )
        assert ingresos_count == 0
        pegue = db.get(Pegue, ids["id_pegue"])
        assert pegue is not None
        assert pegue.fecha_instalacion == date(2025, 1, 15)

    control = cliente.get("/api/v1/contabilidad/control-mensual?anio=2026&mes=1", headers=headers)
    assert control.status_code == 200, control.text
    assert Decimal(control.json()["ingresos"]["vigentes_monto"]) == Decimal("0.00")


def test_regularizacion_aislamiento_multijunta(cliente: TestClient, engine: Engine) -> None:
    junta_a = _junta_con_conexion(engine)
    junta_b = _junta_con_conexion(engine)
    headers_b = _sesion(cliente, engine, junta_b["junta_id"])

    # Junta B no puede listar ni crear regularizaciones en la conexión de Junta A.
    resp_get = cliente.get(
        f"/api/v1/conexiones/{junta_a['id_pegue']}/regularizaciones", headers=headers_b
    )
    assert resp_get.status_code == 404

    resp_post = cliente.post(
        f"/api/v1/conexiones/{junta_a['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-01",
            "periodo_hasta": "2026-01",
            "referencia_documento": "REC-INTENTO",
            "fecha_documento": "2026-01-10",
            "motivo": "Intento de acceso cruzado entre juntas.",
        },
        headers=headers_b,
    )
    assert resp_post.status_code == 404


def test_regularizacion_validaciones_rango_y_motivo(cliente: TestClient, engine: Engine) -> None:
    ids = _junta_con_conexion(engine)
    headers = _sesion(cliente, engine, ids["junta_id"])

    rango_invalido = cliente.post(
        f"/api/v1/conexiones/{ids['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-05",
            "periodo_hasta": "2026-02",
            "referencia_documento": "REC-01",
            "fecha_documento": "2026-02-20",
            "motivo": "Motivo válido de más de diez caracteres.",
        },
        headers=headers,
    )
    assert rango_invalido.status_code == 400

    motivo_corto = cliente.post(
        f"/api/v1/conexiones/{ids['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-01",
            "periodo_hasta": "2026-02",
            "referencia_documento": "REC-01",
            "fecha_documento": "2026-02-20",
            "motivo": "corto",
        },
        headers=headers,
    )
    assert motivo_corto.status_code == 422


def test_regularizacion_traslape_anulacion_y_reporte(cliente: TestClient, engine: Engine) -> None:
    junta_a = _junta_con_conexion(engine)
    junta_b = _junta_con_conexion(engine)
    headers_a = _sesion(cliente, engine, junta_a["junta_id"])
    headers_b = _sesion(cliente, engine, junta_b["junta_id"])

    # Crear regularización inicial para enero-febrero 2026.
    r1 = cliente.post(
        f"/api/v1/conexiones/{junta_a['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-01",
            "periodo_hasta": "2026-02",
            "referencia_documento": "REC-ANT-01",
            "fecha_documento": "2026-02-15",
            "motivo": "Regularización respaldada por recibo físico.",
        },
        headers=headers_a,
    )
    assert r1.status_code == 201, r1.text
    id_reg = r1.json()["id"]

    # Traslape con rango activo -> 409.
    traslape = cliente.post(
        f"/api/v1/conexiones/{junta_a['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-02",
            "periodo_hasta": "2026-03",
            "referencia_documento": "REC-ANT-02",
            "fecha_documento": "2026-03-10",
            "motivo": "Intento de traslape con regularización activa.",
        },
        headers=headers_a,
    )
    assert traslape.status_code == 409

    # Reporte consolidado de Junta A: 1 activa, 2 meses, L 240.00.
    rep_a = cliente.get("/api/v1/contabilidad/regularizaciones", headers=headers_a)
    assert rep_a.status_code == 200, rep_a.text
    datos_a = rep_a.json()
    assert datos_a["total_activos"] == 1
    assert datos_a["total_meses_cubiertos"] == 2
    assert Decimal(datos_a["monto_estimado_total"]) == Decimal("240.00")

    # Reporte de Junta B no ve las regularizaciones de Junta A.
    rep_b = cliente.get("/api/v1/contabilidad/regularizaciones", headers=headers_b)
    assert rep_b.status_code == 200, rep_b.text
    assert rep_b.json()["total_registros"] == 0

    # Anular la regularización de Junta A.
    anulada = cliente.post(
        f"/api/v1/conexiones/{junta_a['id_pegue']}/regularizaciones/{id_reg}/anular",
        json={"motivo": "El recibo correspondía a otra conexión distinta."},
        headers=headers_a,
    )
    assert anulada.status_code == 200, anulada.text
    assert anulada.json()["estado"] == "ANULADA"
    assert anulada.json()["motivo_anulacion"] == "El recibo correspondía a otra conexión distinta."

    # Tras anular, vuelven los 3 meses vencidos (L 360.00) y el reporte muestra 0 activos.
    estado_post = cliente.get(
        f"/api/v1/estado-cuenta?id_pegue={junta_a['id_pegue']}&anio=2026", headers=headers_a
    )
    assert estado_post.status_code == 200, estado_post.text
    assert estado_post.json()["resumen"]["meses_vencidos"] == 3
    assert Decimal(estado_post.json()["resumen"]["adeudado_total"]) == Decimal("360.00")

    rep_post = cliente.get("/api/v1/contabilidad/regularizaciones", headers=headers_a)
    assert rep_post.status_code == 200, rep_post.text
    assert rep_post.json()["total_registros"] == 1
    assert rep_post.json()["total_activos"] == 0
    assert rep_post.json()["total_meses_cubiertos"] == 0
    assert Decimal(rep_post.json()["monto_estimado_total"]) == Decimal("0.00")

    # Ahora sí permite volver a regularizar el mismo rango (la anterior está ANULADA).
    r2 = cliente.post(
        f"/api/v1/conexiones/{junta_a['id_pegue']}/regularizaciones",
        json={
            "periodo_desde": "2026-01",
            "periodo_hasta": "2026-02",
            "referencia_documento": "REC-ANT-CORRECTO",
            "fecha_documento": "2026-02-20",
            "motivo": "Regularización corregida con recibo correcto.",
        },
        headers=headers_a,
    )
    assert r2.status_code == 201, r2.text
