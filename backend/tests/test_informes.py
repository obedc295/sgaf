"""Pruebas de informes, exportaciones y conciliación (Fase 10: RF-11…RF-14).

Corren contra PostgreSQL real con la API completa (TestClient). Cada prueba
crea su propia junta para que los totales no dependan de los datos de las
demás (los endpoints confirman, sin rollback).

Cubre: cuadre de totales del informe contra la base, aislamiento entre
juntas, permisos de lectura/exportación (PDF y CSV) y conciliación 2f.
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
    Egreso,
    EstadoPegue,
    Ingreso,
    Junta,
    Lugar,
    Persona,
    Rol,
    Usuario,
    UsuarioJunta,
)

HOY = date.today()


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _sufijo() -> str:
    return uuid4().hex[:10]


def _junta_propia(engine: Engine) -> dict[str, int]:
    """Junta aislada con lugar y persona (catálogo global ACTIVO)."""
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Informes {_sufijo()}",
            codigo=f"INF{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion=f"Sector Informes {_sufijo()[:4]}",
            tipo_lugar="SECTOR",
        )
        persona = Persona(
            junta_id=junta.id_junta,
            nombre_completo=f"Titular Informes {_sufijo()}",
            identidad=f"08{_sufijo()}",
        )
        db.add_all([lugar, persona])
        estado = db.scalar(select(EstadoPegue).where(EstadoPegue.nombre == "ACTIVO"))
        assert estado is not None
        db.flush()
        ids = {
            "junta_id": junta.id_junta,
            "id_lugar": lugar.id_lugar,
            "id_persona": persona.id_persona,
            "id_estado_pegue": estado.id_estado_pegue,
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
    rol: str = "TESORERIA",
) -> dict[str, str]:
    nombre = f"inf_{_sufijo()}"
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


def _alta_con_cobro(
    cliente: TestClient, headers: dict[str, str], ids: dict[str, int]
) -> tuple[int, Decimal]:
    """Alta de abonado + tarifa + mensualidad + cobro del mes (L 130)."""
    alta = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": f"Abonado Informes {_sufijo()}",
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
    tarifa = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Tarifa Informes {_sufijo()}",
            "cargo_base": "100.00",
            "valor_x_persona": "10.00",
            "vigente_desde": "2026-01-01",
        },
        headers=headers,
    )
    assert tarifa.status_code == 201, tarifa.text
    generadas = cliente.post(
        "/api/v1/mensualidades/generar",
        json={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert generadas.status_code == 201, generadas.text
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    periodo = next((p for p in pendientes if p["anio"] == HOY.year and p["mes"] == HOY.month), None)
    assert periodo is not None
    cobro = cliente.post(
        "/api/v1/cobros",
        json={
            "id_pegue": id_pegue,
            "mensualidades": [periodo["id_mensualidad"]],
            "adelantados": 0,
            "nombre_pagador": "Pagador de Prueba",
            "fecha": HOY.isoformat(),
        },
        headers=headers,
    )
    assert cobro.status_code == 201, cobro.text
    return id_pegue, Decimal("130")


def _crear_egreso(cliente: TestClient, headers: dict[str, str], *, monto: str = "200.00") -> None:
    tipos = cliente.get("/api/v1/comprobantes/tipos", headers=headers).json()
    assert tipos
    conceptos = cliente.get("/api/v1/egresos/conceptos", headers=headers).json()
    assert conceptos
    respuesta = cliente.post(
        "/api/v1/egresos",
        json={
            "id_concepto": conceptos[0]["id_concepto"],
            "monto": monto,
            "fecha": HOY.isoformat(),
            "descripcion": "Material de mantenimiento",
            "beneficiario": "Ferretería El Progreso",
            "comprobante": {
                "id_tipo_comprobante": tipos[0]["id_tipo_comprobante"],
                "numero_documento": f"F-{_sufijo()[:6].upper()}",
                "fecha": HOY.isoformat(),
            },
        },
        headers=headers,
    )
    assert respuesta.status_code == 201, respuesta.text


# ------------------------------------------------- informe y tablero


def test_informe_financiero_y_control_cuadran_con_la_base(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """RF-11/RF-12: totales, desgloses y movimientos contra la base real."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    _alta_con_cobro(cliente, headers, ids)
    _crear_egreso(cliente, headers)

    informe = cliente.get(
        "/api/v1/informes/financiero",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert informe.status_code == 200, informe.text
    vista = informe.json()
    assert Decimal(str(vista["ingresos"]["vigentes_monto"])) == Decimal("130")
    assert Decimal(str(vista["egresos"]["vigentes_monto"])) == Decimal("200")
    assert vista["estado"] == "ABIERTO"
    assert vista["abonados"]["total_conexiones"] == 1
    assert vista["abonados"]["al_dia"] == 1
    # Los desgloses por concepto suman exactamente el total vigente.
    assert sum(Decimal(str(t["monto"])) for t in vista["ingresos_por_concepto"]) == Decimal("130")
    assert sum(Decimal(str(t["monto"])) for t in vista["egresos_por_concepto"]) == Decimal("200")

    # Cuadre directo contra la base (sin pasar por la API).
    with Session(engine) as db:
        ingresos = db.scalar(
            select(func.coalesce(func.sum(Ingreso.monto), 0)).where(
                Ingreso.junta_id == ids["junta_id"],
                Ingreso.fecha >= date(HOY.year, HOY.month, 1),
                Ingreso.fecha <= HOY,
                Ingreso.anulado_en.is_(None),
            )
        )
        egresos = db.scalar(
            select(func.coalesce(func.sum(Egreso.monto), 0)).where(
                Egreso.junta_id == ids["junta_id"],
                Egreso.fecha >= date(HOY.year, HOY.month, 1),
                Egreso.fecha <= HOY,
                Egreso.anulado_en.is_(None),
            )
        )
    assert Decimal(str(ingresos)) == Decimal(str(vista["ingresos"]["vigentes_monto"]))
    assert Decimal(str(egresos)) == Decimal(str(vista["egresos"]["vigentes_monto"]))

    # RF-11: el control lista cada movimiento con número, descripción y monto.
    control = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert control.status_code == 200, control.text
    movimientos = control.json()["movimientos"]
    assert len(movimientos) == 2
    assert [m["numero"] for m in movimientos] == [1, 2]
    tipos = {m["tipo"] for m in movimientos}
    assert tipos == {"INGRESO", "EGRESO"}
    recibo = next(m for m in movimientos if m["tipo"] == "INGRESO")
    assert recibo["referencia"].startswith("Recibo No.")
    assert Decimal(str(recibo["monto"])) == Decimal("130")

    # El tablero del mes en curso trae las mismas cifras.
    resumen = cliente.get("/api/v1/informes/resumen", headers=headers)
    assert resumen.status_code == 200, resumen.text
    tablero = resumen.json()
    assert tablero["periodo"] == vista["periodo"]
    assert Decimal(str(tablero["ingresos"]["vigentes_monto"])) == Decimal("130")
    assert Decimal(str(tablero["egresos"]["vigentes_monto"])) == Decimal("200")
    assert tablero["abonados"]["total_conexiones"] == 1


def test_informes_respeta_el_aislamiento_entre_juntas(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Los indicadores, el informe y los CSV de una junta no ven a otra."""
    ids_a = _junta_propia(engine)
    headers_a = _sesion(cliente, engine, ids_a)
    _alta_con_cobro(cliente, headers_a, ids_a)

    ids_b = _junta_propia(engine)
    headers_b = _sesion(cliente, engine, ids_b)

    resumen_b = cliente.get("/api/v1/informes/resumen", headers=headers_b).json()
    assert Decimal(str(resumen_b["ingresos"]["vigentes_monto"])) == Decimal("0")
    assert resumen_b["abonados"]["total_conexiones"] == 0

    informe_b = cliente.get(
        "/api/v1/informes/financiero",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers_b,
    ).json()
    assert Decimal(str(informe_b["ingresos"]["vigentes_monto"])) == Decimal("0")
    assert informe_b["ingresos_por_concepto"] == []

    csv_b = cliente.get("/api/v1/informes/morosos.csv", headers=headers_b)
    assert csv_b.status_code == 200
    assert "Titular Informes" not in csv_b.text

    control_b = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers_b,
    ).json()
    assert control_b["movimientos"] == []


# ------------------------------------------------------ exportaciones


def test_exportaciones_exigen_permiso_y_entregan_archivo(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """`ver_informes` lee; `exportar_informes` descarga PDF y CSV."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    _alta_con_cobro(cliente, headers, ids)

    lectura = cliente.get(
        "/api/v1/informes/financiero",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert lectura.status_code == 200

    pdf = cliente.get(
        "/api/v1/informes/financiero/archivo",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert pdf.status_code == 200, pdf.text
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")
    assert "informe_financiero_" in pdf.headers["content-disposition"]

    control_pdf = cliente.get(
        "/api/v1/informes/control/archivo",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert control_pdf.status_code == 200, control_pdf.text
    assert control_pdf.content.startswith(b"%PDF")

    csv_abonados = cliente.get("/api/v1/informes/abonados.csv", headers=headers)
    assert csv_abonados.status_code == 200, csv_abonados.text
    assert csv_abonados.headers["content-type"].startswith("text/csv")
    assert csv_abonados.content.startswith(b"\xef\xbb\xbfClave")
    csv_morosos = cliente.get("/api/v1/informes/morosos.csv", headers=headers)
    assert csv_morosos.status_code == 200
    assert "Monto adeudado" in csv_morosos.text

    # SECRETARIA tiene `ver_informes` pero no `exportar_informes`.
    headers_secretaria = _sesion(cliente, engine, ids, rol="SECRETARIA")
    lectura_ok = cliente.get(
        "/api/v1/informes/financiero",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers_secretaria,
    )
    assert lectura_ok.status_code == 200
    pdf_denegado = cliente.get(
        "/api/v1/informes/financiero/archivo",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers_secretaria,
    )
    assert pdf_denegado.status_code == 403
    csv_denegado = cliente.get("/api/v1/informes/morosos.csv", headers=headers_secretaria)
    assert csv_denegado.status_code == 403


# ------------------------------------------------------- conciliación


def test_conciliacion_compara_talonarios_y_exige_observaciones(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """CU-05 2f: totales del sistema, observaciones si hay diferencia (RF-14)."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    _alta_con_cobro(cliente, headers, ids)

    # Vista previa con el período propuesto (sin conciliación previa: ~3 meses).
    preview = cliente.get("/api/v1/conciliaciones/preview", headers=headers)
    assert preview.status_code == 200, preview.text
    vista = preview.json()
    assert vista["ultima_conciliacion"] is None
    assert vista["fecha_hasta"] == HOY.isoformat()
    assert vista["vigentes_cantidad"] == 1
    assert Decimal(str(vista["total_sistema"])) == Decimal("130")
    assert vista["numeros_faltantes"] == []

    # Cuadra: se guarda sin observaciones.
    exacta = cliente.post(
        "/api/v1/conciliaciones",
        json={
            "fecha_desde": vista["fecha_desde"],
            "fecha_hasta": vista["fecha_hasta"],
            "total_talonarios": "130.00",
        },
        headers=headers,
    )
    assert exacta.status_code == 201, exacta.text
    assert Decimal(str(exacta.json()["diferencia"])) == Decimal("0")

    # Diferencia sin observaciones: rechazada (R2).
    sin_observaciones = cliente.post(
        "/api/v1/conciliaciones",
        json={
            "fecha_desde": vista["fecha_desde"],
            "fecha_hasta": vista["fecha_hasta"],
            "total_talonarios": "100.00",
        },
        headers=headers,
    )
    assert sin_observaciones.status_code == 400
    assert "observaciones" in sin_observaciones.json()["detail"].lower()

    # Con observaciones documentadas: se guarda.
    con_observaciones = cliente.post(
        "/api/v1/conciliaciones",
        json={
            "fecha_desde": vista["fecha_desde"],
            "fecha_hasta": vista["fecha_hasta"],
            "total_talonarios": "100.00",
            "observaciones": "Falta un recibo del talonario; se rastrea con la tesorería.",
        },
        headers=headers,
    )
    assert con_observaciones.status_code == 201, con_observaciones.text
    assert Decimal(str(con_observaciones.json()["diferencia"])) == Decimal("30")

    # Período invertido y fecha futura: rechazados (R2).
    invertido = cliente.post(
        "/api/v1/conciliaciones",
        json={
            "fecha_desde": "2026-12-31",
            "fecha_hasta": "2026-12-01",
            "total_talonarios": "130.00",
        },
        headers=headers,
    )
    assert invertido.status_code == 400

    # Guardar no altera los registros: el recibo sigue vigente.
    recibos = cliente.get("/api/v1/recibos", headers=headers)
    assert recibos.status_code == 200
    assert recibos.json()["total"] == 1

    listado = cliente.get("/api/v1/conciliaciones", headers=headers)
    assert listado.status_code == 200
    assert listado.json()["total"] == 2
    assert listado.json()["items"][0]["observaciones"]

    # Aislamiento: la otra junta no ve estas conciliaciones ni estos montos.
    ids_b = _junta_propia(engine)
    headers_b = _sesion(cliente, engine, ids_b)
    preview_b = cliente.get("/api/v1/conciliaciones/preview", headers=headers_b).json()
    assert Decimal(str(preview_b["total_sistema"])) == Decimal("0")
    listado_b = cliente.get("/api/v1/conciliaciones", headers=headers_b).json()
    assert listado_b["total"] == 0
