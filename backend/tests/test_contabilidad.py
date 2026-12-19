"""Pruebas de egresos y contabilidad: CU-05, RF-09…RF-12 (Fase 09).

Corren contra PostgreSQL real con la API completa (TestClient). Cada prueba
crea su propia junta para que los totales del control mensual no dependan de
los datos que dejan las demás pruebas (los endpoints confirman, sin rollback).

Cubre: comprobante obligatorio y compartido, anulación, R5 en mes cerrado,
cálculo de saldo, cierre con traslado, adjuntos y permisos.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.main import app
from app.models import EstadoPegue, Junta, Lugar, Persona, Rol, Usuario, UsuarioJunta
from app.services.cobros import comunes

HOY = date.today()


def _sufijo() -> str:
    return uuid4().hex[:10]


def _mes_atras(n: int) -> tuple[int, int]:
    """Año/mes de hace `n` meses (se salta el año si hace falta)."""
    total = HOY.year * 12 + (HOY.month - 1) - n
    return total // 12, total % 12 + 1


def _mes_siguiente(anio: int, mes: int) -> tuple[int, int]:
    return (anio + 1, 1) if mes == 12 else (anio, mes + 1)


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _junta_propia(engine: Engine) -> dict[str, int]:
    """Junta aislada con lugar y persona (catálogo global ACTIVO)."""
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Conta {_sufijo()}",
            codigo=f"CTA{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion=f"Sector Conta {_sufijo()[:4]}",
            tipo_lugar="SECTOR",
        )
        persona = Persona(
            junta_id=junta.id_junta,
            nombre_completo=f"Titular Conta {_sufijo()}",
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
    """Crea un usuario del rol dado, entra y activa la junta; devuelve headers."""
    nombre = f"conta_{_sufijo()}"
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


def _tipo_comprobante(cliente: TestClient, headers: dict[str, str]) -> int:
    respuesta = cliente.get("/api/v1/comprobantes/tipos", headers=headers)
    assert respuesta.status_code == 200, respuesta.text
    tipos = respuesta.json()
    assert tipos, "el catálogo de tipos de comprobante debe venir sembrado"
    return int(tipos[0]["id_tipo_comprobante"])


def _concepto_egreso(cliente: TestClient, headers: dict[str, str]) -> int:
    respuesta = cliente.get("/api/v1/egresos/conceptos", headers=headers)
    assert respuesta.status_code == 200, respuesta.text
    conceptos = respuesta.json()
    assert conceptos, "debe haber conceptos de gasto sembrados"
    return int(conceptos[0]["id_concepto"])


def _concepto_ingreso(cliente: TestClient, headers: dict[str, str]) -> int:
    respuesta = cliente.get("/api/v1/conceptos", headers=headers)
    assert respuesta.status_code == 200, respuesta.text
    return int(respuesta.json()[0]["id_concepto"])


def _crear_egreso(
    cliente: TestClient,
    headers: dict[str, str],
    *,
    id_concepto: int,
    id_tipo_comprobante: int,
    monto: str = "200.00",
    fecha: date = HOY,
    id_comprobante: int | None = None,
    comprobante: dict | None = None,
) -> httpx.Response:
    cuerpo: dict = {
        "id_concepto": id_concepto,
        "monto": monto,
        "fecha": fecha.isoformat(),
        "descripcion": "Material de mantenimiento",
        "beneficiario": "Ferretería El Progreso",
    }
    if id_comprobante is not None:
        cuerpo["id_comprobante"] = id_comprobante
    if comprobante is not None:
        cuerpo["comprobante"] = comprobante
    elif id_comprobante is None:
        cuerpo["comprobante"] = {
            "id_tipo_comprobante": id_tipo_comprobante,
            "numero_documento": f"F-{_sufijo()[:6].upper()}",
            "proveedor": "Ferretería El Progreso",
            "fecha": fecha.isoformat(),
        }
    return cliente.post("/api/v1/egresos", json=cuerpo, headers=headers)


# ------------------------------------------------- registro y consulta


def test_registro_de_egreso_exige_comprobante_y_respeta_juntas(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """RNF-04: sin comprobante no hay egreso; concepto de gasto; aislamiento."""
    ids_a = _junta_propia(engine)
    headers_a = _sesion(cliente, engine, ids_a)
    id_tipo = _tipo_comprobante(cliente, headers_a)
    id_concepto = _concepto_egreso(cliente, headers_a)

    # Comprobante obligatorio (exactamente uno de los dos caminos).
    sin_comprobante = cliente.post(
        "/api/v1/egresos",
        json={
            "id_concepto": id_concepto,
            "monto": "50.00",
            "fecha": HOY.isoformat(),
            "descripcion": "Sin respaldo",
        },
        headers=headers_a,
    )
    assert sin_comprobante.status_code == 400
    assert "comprobante" in sin_comprobante.json()["detail"].lower()

    # Un concepto de ingreso no sirve como tipo de gasto (RF-10).
    concepto_ingreso = _concepto_ingreso(cliente, headers_a)
    concepto_malo = _crear_egreso(
        cliente,
        headers_a,
        id_concepto=concepto_ingreso,
        id_tipo_comprobante=id_tipo,
        comprobante={"id_tipo_comprobante": id_tipo, "fecha": HOY.isoformat()},
    )
    assert concepto_malo.status_code == 400

    # Alta con comprobante nuevo en el mismo acto.
    creado = _crear_egreso(cliente, headers_a, id_concepto=id_concepto, id_tipo_comprobante=id_tipo)
    assert creado.status_code == 201, creado.text
    egreso = creado.json()
    assert egreso["vigente"] is True
    assert egreso["autorizado_por_nombre"]
    assert egreso["comprobante"]["tipo"]
    assert Decimal(str(egreso["monto"])) == Decimal("200")

    # Comprobante compartido: otro gasto reutiliza el mismo comprobante (3a/8a).
    compartido = _crear_egreso(
        cliente,
        headers_a,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        monto="80.00",
        id_comprobante=egreso["id_comprobante"],
    )
    assert compartido.status_code == 201, compartido.text
    assert compartido.json()["id_comprobante"] == egreso["id_comprobante"]

    # Consulta con totales por tipo de gasto (2b).
    listado = cliente.get("/api/v1/egresos", headers=headers_a)
    assert listado.status_code == 200, listado.text
    datos = listado.json()
    assert datos["total"] == 2
    assert Decimal(str(datos["total_vigentes"])) == Decimal("280")
    assert Decimal(str(datos["total_anulados"])) == Decimal("0")
    assert len(datos["totales_por_concepto"]) == 1
    assert Decimal(str(datos["totales_por_concepto"][0]["monto"])) == Decimal("280")

    filtrado = cliente.get(
        "/api/v1/egresos", params={"proveedor": "ferretería"}, headers=headers_a
    ).json()
    assert filtrado["total"] == 2
    sin_resultado = cliente.get(
        "/api/v1/egresos", params={"proveedor": "No Existe S.A."}, headers=headers_a
    ).json()
    assert sin_resultado["total"] == 0

    # FISCALÍA consulta (ver_informes) pero no registra (gestionar_egresos).
    headers_fiscal = _sesion(cliente, engine, ids_a, rol="FISCALIA")
    consulta_fiscal = cliente.get("/api/v1/egresos", headers=headers_fiscal)
    assert consulta_fiscal.status_code == 200, consulta_fiscal.text
    assert consulta_fiscal.json()["total"] == 2
    escritura_fiscal = _crear_egreso(
        cliente,
        headers_fiscal,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        comprobante={"id_tipo_comprobante": id_tipo, "fecha": HOY.isoformat()},
    )
    assert escritura_fiscal.status_code == 403

    # Cada junta ve solo lo suyo (D-020): la junta B no ve ni reutiliza.
    ids_b = _junta_propia(engine)
    headers_b = _sesion(cliente, engine, ids_b)
    ajeno = cliente.get("/api/v1/egresos", headers=headers_b)
    assert ajeno.status_code == 200
    assert ajeno.json()["total"] == 0
    comprobante_ajeno = _crear_egreso(
        cliente,
        headers_b,
        id_concepto=_concepto_egreso(cliente, headers_b),
        id_tipo_comprobante=_tipo_comprobante(cliente, headers_b),
        id_comprobante=egreso["id_comprobante"],
    )
    assert comprobante_ajeno.status_code == 404


# ------------------------------------------------------- anulación y R5


def test_anulacion_de_egreso_y_bloqueo_del_mes_cerrado(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """CU-05 2a/2a': anula con motivo; R5 bloquea registro y anulación."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    id_tipo = _tipo_comprobante(cliente, headers)
    id_concepto = _concepto_egreso(cliente, headers)

    a_anular = _crear_egreso(cliente, headers, id_concepto=id_concepto, id_tipo_comprobante=id_tipo)
    assert a_anular.status_code == 201
    id_anular = a_anular.json()["id_egreso"]

    # Otro egreso que queda vigente hasta que se cierre el mes.
    para_cerrar = _crear_egreso(
        cliente, headers, id_concepto=id_concepto, id_tipo_comprobante=id_tipo, monto="75.00"
    )
    assert para_cerrar.status_code == 201
    id_cerrar = para_cerrar.json()["id_egreso"]

    # FISCALÍA no tiene `gestionar_egresos`.
    headers_fiscal = _sesion(cliente, engine, ids, rol="FISCALIA")
    denegado = cliente.post(
        f"/api/v1/egresos/{id_anular}/anular",
        json={"motivo": "Registrado por error"},
        headers=headers_fiscal,
    )
    assert denegado.status_code == 403

    # Motivo obligatorio (mínimo 3 caracteres, R2).
    corto = cliente.post(
        f"/api/v1/egresos/{id_anular}/anular", json={"motivo": "x"}, headers=headers
    )
    assert corto.status_code == 422

    anulado = cliente.post(
        f"/api/v1/egresos/{id_anular}/anular",
        json={"motivo": "Pago doble, se devuelve al proveedor"},
        headers=headers,
    )
    assert anulado.status_code == 200, anulado.text
    resultado = anulado.json()
    assert resultado["anulado_en"]
    assert resultado["motivo_anulacion"] == "Pago doble, se devuelve al proveedor"
    assert Decimal(str(resultado["monto"])) == Decimal("200")

    # No se borra nada: sigue en el listado, marcado como anulado.
    listado = cliente.get("/api/v1/egresos", headers=headers).json()
    assert listado["total"] == 2
    assert Decimal(str(listado["total_anulados"])) == Decimal("200")
    assert Decimal(str(listado["total_vigentes"])) == Decimal("75")
    filas = {f["id_egreso"]: f for f in listado["items"]}
    assert filas[id_anular]["vigente"] is False
    assert filas[id_anular]["motivo_anulacion"]

    repetido = cliente.post(
        f"/api/v1/egresos/{id_anular}/anular",
        json={"motivo": "Otra vez por error"},
        headers=headers,
    )
    assert repetido.status_code == 409

    # Cierre del mes en curso: primero el saldo inicial, luego el cierre.
    saldo = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": HOY.year, "mes": HOY.month, "saldo": "500.00"},
        headers=headers,
    )
    assert saldo.status_code == 200, saldo.text
    cierre = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": HOY.year, "mes": HOY.month, "notas_aclaratorias": "Cierre de prueba"},
        headers=headers,
    )
    assert cierre.status_code == 201, cierre.text
    assert Decimal(str(cierre.json()["saldo_final"])) == Decimal("425")

    # R5: ni registrar ni anular operaciones con fecha en el mes cerrado.
    nuevo = _crear_egreso(cliente, headers, id_concepto=id_concepto, id_tipo_comprobante=id_tipo)
    assert nuevo.status_code == 409
    assert "cerrado" in nuevo.json()["detail"].lower()
    anular_cerrado = cliente.post(
        f"/api/v1/egresos/{id_cerrar}/anular",
        json={"motivo": "Se anula tras el cierre"},
        headers=headers,
    )
    assert anular_cerrado.status_code == 409
    assert "cerrado" in anular_cerrado.json()["detail"].lower()

    # Un comprobante del mes cerrado tampoco admite cambios (R5).
    comprobante = cliente.post(
        "/api/v1/comprobantes",
        json={"id_tipo_comprobante": id_tipo, "fecha": HOY.isoformat()},
        headers=headers,
    )
    assert comprobante.status_code == 409


# --------------------------------------------- control mensual y cierre


def test_control_mensual_calcula_el_saldo_y_el_cierre_traslada(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """CU-05 2d/2e: saldo inicial digitado, totales y traslado al mes siguiente."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    id_tipo = _tipo_comprobante(cliente, headers)
    id_concepto = _concepto_egreso(cliente, headers)

    # Ingreso del mes en curso: alta + tarifa + mensualidad + cobro (L 130).
    alta = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": f"Abonado Conta {_sufijo()}",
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
            "descripcion": f"Tarifa Conta {_sufijo()}",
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

    # Sin saldo inicial todavía el control no puede cerrar el saldo.
    previo = _mes_atras(1)
    egreso_previo = _crear_egreso(
        cliente,
        headers,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        fecha=date(previo[0], previo[1], 1),
    )
    assert egreso_previo.status_code == 201, egreso_previo.text

    control = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert control.status_code == 200, control.text
    vista = control.json()
    assert vista["estado"] == "ABIERTO"
    assert vista["saldo_inicial"] is None
    assert vista["saldo_final"] is None
    assert vista["abonados"]["total_conexiones"] == 1

    # La junta digita el saldo inicial del primer período (D-053).
    saldo = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": HOY.year, "mes": HOY.month, "saldo": "1000.00"},
        headers=headers,
    )
    assert saldo.status_code == 200, saldo.text

    # Egreso del mes en curso: L 200.
    egreso = _crear_egreso(cliente, headers, id_concepto=id_concepto, id_tipo_comprobante=id_tipo)
    assert egreso.status_code == 201, egreso.text

    control = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    ).json()
    assert Decimal(str(control["saldo_inicial"])) == Decimal("1000")
    assert Decimal(str(control["ingresos"]["vigentes_monto"])) == Decimal("130")
    assert control["ingresos"]["vigentes_cantidad"] == 1
    assert Decimal(str(control["egresos"]["vigentes_monto"])) == Decimal("200")
    # saldo_final = saldo_inicial + ingresos vigentes − egresos vigentes.
    assert Decimal(str(control["saldo_final"])) == Decimal("930")

    # Anular el egreso cambia el saldo del período (sigue sin borrarse).
    anulado = cliente.post(
        f"/api/v1/egresos/{egreso.json()['id_egreso']}/anular",
        json={"motivo": "Registro equivocado del mes"},
        headers=headers,
    )
    assert anulado.status_code == 200, anulado.text
    control = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    ).json()
    assert Decimal(str(control["egresos"]["vigentes_monto"])) == Decimal("0")
    assert Decimal(str(control["egresos"]["anulados_monto"])) == Decimal("200")
    assert Decimal(str(control["saldo_final"])) == Decimal("1130")

    # No se puede cerrar el mes con un mes anterior abierto (D-054).
    cierre_prematuro = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert cierre_prematuro.status_code == 409
    assert "anteriores" in cierre_prematuro.json()["detail"]

    # Se cierra primero el mes anterior (saldo inicial del período previo).
    saldo_previo = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": previo[0], "mes": previo[1], "saldo": "500.00"},
        headers=headers,
    )
    assert saldo_previo.status_code == 200, saldo_previo.text
    cierre_previo = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": previo[0], "mes": previo[1]},
        headers=headers,
    )
    assert cierre_previo.status_code == 201, cierre_previo.text
    # saldo_final del mes anterior = 500 − 200 (el egreso fechado allí).
    assert Decimal(str(cierre_previo.json()["saldo_final"])) == Decimal("300")

    # Ahora sí se cierra el mes en curso y traslada su saldo final.
    cierre = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": HOY.year, "mes": HOY.month, "notas_aclaratorias": "Sin observaciones"},
        headers=headers,
    )
    assert cierre.status_code == 201, cierre.text
    datos_cierre = cierre.json()
    assert Decimal(str(datos_cierre["saldo_final"])) == Decimal("1130")
    sig_anio, sig_mes = _mes_siguiente(HOY.year, HOY.month)
    assert datos_cierre["trasladado_a"] == comunes.periodo_anio_mes(sig_anio, sig_mes)

    # El mes siguiente nace con el saldo trasladado y sigue abierto.
    siguiente = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": sig_anio, "mes": sig_mes},
        headers=headers,
    ).json()
    assert siguiente["estado"] == "ABIERTO"
    assert Decimal(str(siguiente["saldo_inicial"])) == Decimal("1130")
    # Ese saldo viene del cierre: ya no se puede re-digitado.
    cambio = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": sig_anio, "mes": sig_mes, "saldo": "9999.00"},
        headers=headers,
    )
    assert cambio.status_code == 409

    # Cerrar dos veces el mismo mes: 409.
    repetido = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert repetido.status_code == 409

    # Estado de los meses del año (CU-05 paso 1).
    meses = cliente.get(
        "/api/v1/contabilidad/meses",
        params={"anio": HOY.year},
        headers=headers,
    )
    assert meses.status_code == 200, meses.text
    por_mes = {m["mes"]: m for m in meses.json()["meses"]}
    assert por_mes[HOY.month]["estado"] == "CERRADO"
    if previo[0] == HOY.year:
        assert por_mes[previo[1]]["estado"] == "CERRADO"
        abiertos = [m for m in por_mes if m not in {HOY.month, previo[1]}]
    else:
        meses_previos = cliente.get(
            "/api/v1/contabilidad/meses",
            params={"anio": previo[0]},
            headers=headers,
        ).json()["meses"]
        assert meses_previos[previo[1] - 1]["estado"] == "CERRADO"
        abiertos = [m for m in por_mes if m != HOY.month]
    assert all(por_mes[m]["estado"] == "ABIERTO" for m in abiertos)

    # Cierre y saldo inicial son solo de `gestionar_cierres`.
    headers_fiscal = _sesion(cliente, engine, ids, rol="FISCALIA")
    denegado = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": HOY.year, "mes": 1},
        headers=headers_fiscal,
    )
    assert denegado.status_code == 403
    lectura = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": HOY.year, "mes": HOY.month},
        headers=headers_fiscal,
    )
    assert lectura.status_code == 200, lectura.text


# ------------------------------------------------------------ adjuntos


def test_adjunto_del_comprobante_se_sube_y_baja_por_junta(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """D-021/RNF-04: archivo privado por junta, formato validado, sin URL."""
    ids_a = _junta_propia(engine)
    headers_a = _sesion(cliente, engine, ids_a)
    id_tipo = _tipo_comprobante(cliente, headers_a)

    comprobante = cliente.post(
        "/api/v1/comprobantes",
        json={
            "id_tipo_comprobante": id_tipo,
            "numero_documento": f"F-{_sufijo()[:6].upper()}",
            "proveedor": "Ferretería El Progreso",
            "fecha": HOY.isoformat(),
        },
        headers=headers_a,
    )
    assert comprobante.status_code == 201, comprobante.text
    id_comprobante = comprobante.json()["id_comprobante"]
    assert comprobante.json()["archivo"] is False

    # Sin archivo: 404 accionable.
    sin_archivo = cliente.get(f"/api/v1/comprobantes/{id_comprobante}/archivo", headers=headers_a)
    assert sin_archivo.status_code == 404

    # Formato no admitido (solo JPG/PNG/WEBP/PDF, 5 MB).
    rechazado = cliente.post(
        f"/api/v1/comprobantes/{id_comprobante}/archivo",
        files={"archivo": ("malware.exe", b"MZ", "application/x-msdownload")},
        headers=headers_a,
    )
    assert rechazado.status_code == 400

    # Subida válida (multipart) y descarga con el mismo contenido.
    contenido = b"\xff\xd8\xff\xe0contenido-de-prueba"
    subido = cliente.post(
        f"/api/v1/comprobantes/{id_comprobante}/archivo",
        files={"archivo": ("factura.jpg", contenido, "image/jpeg")},
        headers=headers_a,
    )
    assert subido.status_code == 200, subido.text
    assert subido.json()["archivo"] is True

    detalle = cliente.get("/api/v1/comprobantes", headers=headers_a).json()
    fila = next(f for f in detalle["items"] if f["id_comprobante"] == id_comprobante)
    assert fila["archivo"] is True

    descarga = cliente.get(f"/api/v1/comprobantes/{id_comprobante}/archivo", headers=headers_a)
    assert descarga.status_code == 200, descarga.text
    assert descarga.content == contenido
    assert descarga.headers["content-type"].startswith("image/jpeg")

    # FISCALÍA descarga (lectura) pero no sube (escritura).
    headers_fiscal = _sesion(cliente, engine, ids_a, rol="FISCALIA")
    assert (
        cliente.get(
            f"/api/v1/comprobantes/{id_comprobante}/archivo", headers=headers_fiscal
        ).status_code
        == 200
    )
    subir_fiscal = cliente.post(
        f"/api/v1/comprobantes/{id_comprobante}/archivo",
        files={"archivo": ("factura.jpg", contenido, "image/jpeg")},
        headers=headers_fiscal,
    )
    assert subir_fiscal.status_code == 403

    # Otra junta no puede ver ni descargar el comprobante (D-020).
    ids_b = _junta_propia(engine)
    headers_b = _sesion(cliente, engine, ids_b)
    ajeno = cliente.get(f"/api/v1/comprobantes/{id_comprobante}/archivo", headers=headers_b)
    assert ajeno.status_code == 404
    listado_b = cliente.get("/api/v1/comprobantes", headers=headers_b).json()
    assert all(f["id_comprobante"] != id_comprobante for f in listado_b["items"])
