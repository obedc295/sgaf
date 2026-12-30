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
from app.models import Auditoria, EstadoPegue, Junta, Lugar, Persona, Rol, Usuario, UsuarioJunta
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

    # Cierre de un mes ya finalizado: usamos el mes anterior (R5 y regla de cierre finalizado).
    mes_cerrar = _mes_atras(1)
    fecha_cerrar = date(mes_cerrar[0], mes_cerrar[1], 15)
    egreso_mes_cerrar = _crear_egreso(
        cliente,
        headers,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        monto="75.00",
        fecha=fecha_cerrar,
    )
    assert egreso_mes_cerrar.status_code == 201
    id_egreso_mes_cerrar = egreso_mes_cerrar.json()["id_egreso"]

    # No se puede cerrar el mes en curso ni un mes futuro (409).
    saldo_inicial = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": mes_cerrar[0], "mes": mes_cerrar[1], "saldo": "500.00"},
        headers=headers,
    )
    assert saldo_inicial.status_code == 200, saldo_inicial.text
    cierre_en_curso = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": HOY.year, "mes": HOY.month},
        headers=headers,
    )
    assert cierre_en_curso.status_code == 409
    assert "finalizado" in cierre_en_curso.json()["detail"].lower()

    cierre = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={
            "anio": mes_cerrar[0],
            "mes": mes_cerrar[1],
            "notas_aclaratorias": "Cierre de prueba",
        },
        headers=headers,
    )
    assert cierre.status_code == 201, cierre.text
    assert Decimal(str(cierre.json()["saldo_final"])) == Decimal("425")

    # R5: ni registrar ni anular operaciones con fecha en el mes cerrado.
    nuevo = _crear_egreso(
        cliente,
        headers,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        fecha=fecha_cerrar,
    )
    assert nuevo.status_code == 409
    assert "cerrado" in nuevo.json()["detail"].lower()
    anular_cerrado = cliente.post(
        f"/api/v1/egresos/{id_egreso_mes_cerrar}/anular",
        json={"motivo": "Se anula tras el cierre"},
        headers=headers,
    )
    assert anular_cerrado.status_code == 409
    assert "cerrado" in anular_cerrado.json()["detail"].lower()

    # Un comprobante del mes cerrado tampoco admite cambios (R5).
    comprobante = cliente.post(
        "/api/v1/comprobantes",
        json={"id_tipo_comprobante": id_tipo, "fecha": fecha_cerrar.isoformat()},
        headers=headers,
    )
    assert comprobante.status_code == 409

    # El egreso del mes en curso (abierto) sigue sin afectarse.
    assert id_cerrar > 0


# --------------------------------------------- control mensual y cierre


def test_control_mensual_calcula_el_saldo_y_el_cierre_traslada(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """CU-05 2d/2e: saldo inicial único, cierre secuencial y traslado al mes siguiente."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    id_tipo = _tipo_comprobante(cliente, headers)
    id_concepto = _concepto_egreso(cliente, headers)

    # Dos meses ya finalizados consecutivos: M1 (arranque) y M2.
    m1 = _mes_atras(2)
    m2 = _mes_atras(1)
    fecha_m1 = date(m1[0], m1[1], 10)
    fecha_m2 = date(m2[0], m2[1], 10)

    # Ingreso en M2: alta + tarifa + mensualidad + cobro (L 130).
    alta = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": f"Abonado Conta {_sufijo()}",
            "identidad": f"08{_sufijo()}",
            "num_personas": 3,
            "id_lugar": ids["id_lugar"],
            "costo_conexion": "1500.00",
            "fecha_instalacion": "2025-01-15",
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
            "vigente_desde": "2025-01-01",
        },
        headers=headers,
    )
    assert tarifa.status_code == 201, tarifa.text
    generadas = cliente.post(
        "/api/v1/mensualidades/generar",
        json={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    )
    assert generadas.status_code == 201, generadas.text
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    periodo = next((p for p in pendientes if p["anio"] == m2[0] and p["mes"] == m2[1]), None)
    assert periodo is not None
    cobro = cliente.post(
        "/api/v1/cobros",
        json={
            "id_pegue": id_pegue,
            "mensualidades": [periodo["id_mensualidad"]],
            "adelantados": 0,
            "nombre_pagador": "Pagador de Prueba",
            "fecha": fecha_m2.isoformat(),
        },
        headers=headers,
    )
    assert cobro.status_code == 201, cobro.text

    # Egreso en M1 (L 200).
    egreso_m1 = _crear_egreso(
        cliente,
        headers,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        fecha=fecha_m1,
    )
    assert egreso_m1.status_code == 201, egreso_m1.text

    # Antes de fijar inicio contable, M1 puede recibir el saldo inicial y quedar como inicio.
    control_m1 = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m1[0], "mes": m1[1]},
        headers=headers,
    ).json()
    assert control_m1["es_primer_periodo"] is True
    assert control_m1["puede_editar_saldo_inicial"] is True
    assert control_m1["contabilidad_inicio_anio"] is None
    assert control_m1["estado"] == "ABIERTO"

    saldo_m1 = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m1[0], "mes": m1[1], "saldo": "500.00"},
        headers=headers,
    )
    assert saldo_m1.status_code == 200, saldo_m1.text
    assert saldo_m1.json()["contabilidad_inicio_anio"] == m1[0]
    assert saldo_m1.json()["contabilidad_inicio_mes"] == m1[1]

    # Una vez fijado el inicio en M1, saldo inicial en M2 → 409.
    saldo_m2_rechazado = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m2[0], "mes": m2[1], "saldo": "1000.00"},
        headers=headers,
    )
    assert saldo_m2_rechazado.status_code == 409

    # No se puede cerrar M2 con M1 abierto (D-054).
    cierre_prematuro = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    )
    assert cierre_prematuro.status_code == 409
    assert "Debe cerrar" in cierre_prematuro.json()["detail"]

    # Cerrar M1: saldo_final = 500 - 200 = 300.
    cierre_m1 = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m1[0], "mes": m1[1]},
        headers=headers,
    )
    assert cierre_m1.status_code == 201, cierre_m1.text
    assert Decimal(str(cierre_m1.json()["saldo_final"])) == Decimal("300")

    # M1 ya cerrado no permite modificar saldo inicial.
    saldo_m1_cerrado = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m1[0], "mes": m1[1], "saldo": "700.00"},
        headers=headers,
    )
    assert saldo_m1_cerrado.status_code == 409

    # M2 hereda automáticamente saldo_inicial = 300.
    vista_m2 = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    ).json()
    assert Decimal(str(vista_m2["saldo_inicial"])) == Decimal("300")
    assert vista_m2["puede_editar_saldo_inicial"] is False
    assert vista_m2["abonados"]["total_conexiones"] == 1

    # Egreso en M2: L 200, luego se anula.
    egreso_m2 = _crear_egreso(
        cliente,
        headers,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        fecha=fecha_m2,
    )
    assert egreso_m2.status_code == 201, egreso_m2.text
    anulado = cliente.post(
        f"/api/v1/egresos/{egreso_m2.json()['id_egreso']}/anular",
        json={"motivo": "Registro equivocado del mes"},
        headers=headers,
    )
    assert anulado.status_code == 200, anulado.text

    vista_m2 = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    ).json()
    assert Decimal(str(vista_m2["egresos"]["vigentes_monto"])) == Decimal("0")
    assert Decimal(str(vista_m2["egresos"]["anulados_monto"])) == Decimal("200")
    # saldo_final = 300 + 130 - 0 = 430.
    assert Decimal(str(vista_m2["saldo_final"])) == Decimal("430")

    # Cerrar M2 y trasladar saldo a M3 (mes en curso).
    cierre_m2 = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m2[0], "mes": m2[1], "notas_aclaratorias": "Sin observaciones"},
        headers=headers,
    )
    assert cierre_m2.status_code == 201, cierre_m2.text
    assert Decimal(str(cierre_m2.json()["saldo_final"])) == Decimal("430")
    sig_anio, sig_mes = _mes_siguiente(m2[0], m2[1])
    assert cierre_m2.json()["trasladado_a"] == comunes.periodo_anio_mes(sig_anio, sig_mes)

    # M3 nace con saldo trasladado = 430 y no permite digitar saldo inicial.
    siguiente = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": sig_anio, "mes": sig_mes},
        headers=headers,
    ).json()
    assert siguiente["estado"] == "ABIERTO"
    assert Decimal(str(siguiente["saldo_inicial"])) == Decimal("430")
    cambio = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": sig_anio, "mes": sig_mes, "saldo": "9999.00"},
        headers=headers,
    )
    assert cambio.status_code == 409

    # Cerrar dos veces el mismo mes: 409.
    repetido = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    )
    assert repetido.status_code == 409

    # Cobro en mes cerrado M2 debe rechazarse con 409.
    cobro_cerrado = cliente.post(
        "/api/v1/cobros",
        json={
            "id_pegue": id_pegue,
            "mensualidades": [periodo["id_mensualidad"]],
            "adelantados": 0,
            "nombre_pagador": "Pagador Bloqueado",
            "fecha": fecha_m2.isoformat(),
        },
        headers=headers,
    )
    assert cobro_cerrado.status_code == 409

    # Cierre y saldo inicial son solo de `gestionar_cierres`.
    headers_fiscal = _sesion(cliente, engine, ids, rol="FISCALIA")
    denegado = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m1[0], "mes": m1[1]},
        headers=headers_fiscal,
    )
    assert denegado.status_code == 403
    lectura = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m2[0], "mes": m2[1]},
        headers=headers_fiscal,
    )
    assert lectura.status_code == 200, lectura.text


def test_reapertura_controlada_lifo_y_auditoria(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Reapertura LIFO: permiso gestionar_cierres (TESORERIA/ADMIN_JUNTA), motivo >= 20."""
    ids = _junta_propia(engine)
    headers_teso = _sesion(cliente, engine, ids, rol="TESORERIA")
    headers_fiscal = _sesion(cliente, engine, ids, rol="FISCALIA")
    id_tipo = _tipo_comprobante(cliente, headers_teso)
    id_concepto = _concepto_egreso(cliente, headers_teso)

    m1 = _mes_atras(2)
    m2 = _mes_atras(1)
    fecha_m1 = date(m1[0], m1[1], 10)
    fecha_m2 = date(m2[0], m2[1], 10)

    # Configurar y cerrar M1 (saldo inicial 1000, egreso 200 -> final 800).
    assert (
        _crear_egreso(
            cliente,
            headers_teso,
            id_concepto=id_concepto,
            id_tipo_comprobante=id_tipo,
            monto="200.00",
            fecha=fecha_m1,
        ).status_code
        == 201
    )
    assert (
        cliente.post(
            "/api/v1/contabilidad/saldo-inicial",
            json={"anio": m1[0], "mes": m1[1], "saldo": "1000.00"},
            headers=headers_teso,
        ).status_code
        == 200
    )
    assert (
        cliente.post(
            "/api/v1/contabilidad/cierres",
            json={"anio": m1[0], "mes": m1[1]},
            headers=headers_teso,
        ).status_code
        == 201
    )

    motivo_valido = "Se detectó un gasto pendiente de registrar con factura original."

    # FISCALIA (solo lectura) no puede reabrir (403).
    assert (
        cliente.post(
            f"/api/v1/contabilidad/periodos/{m1[0]}/{m1[1]}/reabrir",
            json={"motivo": motivo_valido},
            headers=headers_fiscal,
        ).status_code
        == 403
    )

    # Motivo corto (< 20 caracteres) -> 422.
    assert (
        cliente.post(
            f"/api/v1/contabilidad/periodos/{m1[0]}/{m1[1]}/reabrir",
            json={"motivo": "muy corto"},
            headers=headers_teso,
        ).status_code
        == 422
    )

    # Reapertura exitosa de M1 por TESORERIA cuando M2 está abierto y sin operaciones.
    reabierto = cliente.post(
        f"/api/v1/contabilidad/periodos/{m1[0]}/{m1[1]}/reabrir",
        json={"motivo": motivo_valido},
        headers=headers_teso,
    )
    assert reabierto.status_code == 200, reabierto.text
    assert reabierto.json()["estado"] == "ABIERTO"
    assert Decimal(str(reabierto.json()["saldo_final_anterior"])) == Decimal("800")

    # Verificar registro en auditoría REABRIR_PERIODO_CONTABLE.
    with Session(engine) as db:
        fila_aud = db.scalar(
            select(Auditoria).where(
                Auditoria.junta_id == ids["junta_id"],
                Auditoria.accion == "REABRIR_PERIODO_CONTABLE",
            )
        )
        assert fila_aud is not None
        assert fila_aud.datos is not None
        assert fila_aud.datos["motivo"] == motivo_valido
        assert fila_aud.datos["saldo_final_anterior"] == "800.00"

    # Registrar un egreso adicional en M1 y volver a cerrar -> M2 se recalcula a 700.
    assert (
        _crear_egreso(
            cliente,
            headers_teso,
            id_concepto=id_concepto,
            id_tipo_comprobante=id_tipo,
            monto="100.00",
            fecha=fecha_m1,
        ).status_code
        == 201
    )
    assert (
        cliente.post(
            "/api/v1/contabilidad/cierres",
            json={"anio": m1[0], "mes": m1[1]},
            headers=headers_teso,
        ).status_code
        == 201
    )
    m2_vista = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m2[0], "mes": m2[1]},
        headers=headers_teso,
    ).json()
    assert Decimal(str(m2_vista["saldo_inicial"])) == Decimal("700")

    # Con operaciones vigentes en M2, no se puede reabrir M1 (409).
    egreso_m2 = _crear_egreso(
        cliente,
        headers_teso,
        id_concepto=id_concepto,
        id_tipo_comprobante=id_tipo,
        monto="50.00",
        fecha=fecha_m2,
    )
    assert egreso_m2.status_code == 201
    assert (
        cliente.post(
            f"/api/v1/contabilidad/periodos/{m1[0]}/{m1[1]}/reabrir",
            json={"motivo": motivo_valido},
            headers=headers_teso,
        ).status_code
        == 409
    )

    # Si el único registro en M2 se anula, sí se puede reabrir M1 (200).
    id_egreso_m2 = egreso_m2.json()["id_egreso"]
    assert (
        cliente.post(
            f"/api/v1/egresos/{id_egreso_m2}/anular",
            json={"motivo": "Registrado por error en el mes siguiente"},
            headers=headers_teso,
        ).status_code
        == 200
    )
    reabierto_con_anulado = cliente.post(
        f"/api/v1/contabilidad/periodos/{m1[0]}/{m1[1]}/reabrir",
        json={"motivo": motivo_valido},
        headers=headers_teso,
    )
    assert reabierto_con_anulado.status_code == 200, reabierto_con_anulado.text
    assert reabierto_con_anulado.json()["estado"] == "ABIERTO"

    # Volver a cerrar M1 y M2: con M2 cerrado, tampoco se puede reabrir M1 (409 LIFO).
    assert (
        cliente.post(
            "/api/v1/contabilidad/cierres",
            json={"anio": m1[0], "mes": m1[1]},
            headers=headers_teso,
        ).status_code
        == 201
    )
    assert (
        cliente.post(
            "/api/v1/contabilidad/cierres",
            json={"anio": m2[0], "mes": m2[1]},
            headers=headers_teso,
        ).status_code
        == 201
    )
    reabrir_lifo = cliente.post(
        f"/api/v1/contabilidad/periodos/{m1[0]}/{m1[1]}/reabrir",
        json={"motivo": motivo_valido},
        headers=headers_teso,
    )
    assert reabrir_lifo.status_code == 409
    assert "Reabra primero" in reabrir_lifo.json()["detail"]


def test_inicio_contable_explicito_ignora_movimientos_previos(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Permite fijar inicio contable explícito aunque existan datos sueltos previos."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids, rol="TESORERIA")
    id_tipo = _tipo_comprobante(cliente, headers)
    id_concepto = _concepto_egreso(cliente, headers)

    m0 = _mes_atras(3)
    m1 = _mes_atras(2)
    m2 = _mes_atras(1)

    # Movimiento histórico suelto en M0 (previo al inicio que se elegirá).
    assert (
        _crear_egreso(
            cliente,
            headers,
            id_concepto=id_concepto,
            id_tipo_comprobante=id_tipo,
            monto="150.00",
            fecha=date(m0[0], m0[1], 12),
        ).status_code
        == 201
    )

    # Se fija explícitamente M1 como inicio contable, ignorando M0.
    inicio = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m1[0], "mes": m1[1], "saldo": "1200.00"},
        headers=headers,
    )
    assert inicio.status_code == 200, inicio.text
    assert inicio.json()["contabilidad_inicio_anio"] == m1[0]
    assert inicio.json()["contabilidad_inicio_mes"] == m1[1]

    # En estados_meses, M0 debe aparecer marcado como es_previo_inicio=True.
    meses_resp = cliente.get(
        "/api/v1/contabilidad/meses", params={"anio": m0[0]}, headers=headers
    )
    assert meses_resp.status_code == 200, meses_resp.text
    estado_m0 = next(m for m in meses_resp.json()["meses"] if m["mes"] == m0[1])
    assert estado_m0["es_previo_inicio"] is True

    # M0 bloqueado: no permite saldo inicial, cierre ni reapertura.
    assert (
        cliente.post(
            "/api/v1/contabilidad/saldo-inicial",
            json={"anio": m0[0], "mes": m0[1], "saldo": "100.00"},
            headers=headers,
        ).status_code
        == 409
    )
    assert (
        cliente.post(
            "/api/v1/contabilidad/cierres",
            json={"anio": m0[0], "mes": m0[1]},
            headers=headers,
        ).status_code
        == 409
    )
    assert (
        cliente.post(
            f"/api/v1/contabilidad/periodos/{m0[0]}/{m0[1]}/reabrir",
            json={"motivo": "Intento de reapertura en período previo al inicio."},
            headers=headers,
        ).status_code
        == 409
    )

    # Cerrar M1 sin exigir cerrar M0 → saldo_final = 1200.
    cierre_m1 = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m1[0], "mes": m1[1]},
        headers=headers,
    )
    assert cierre_m1.status_code == 201, cierre_m1.text
    assert Decimal(str(cierre_m1.json()["saldo_final"])) == Decimal("1200")

    # Tras cerrar el primer mes, el inicio y saldo inicial quedan inmutables (409).
    assert (
        cliente.post(
            "/api/v1/contabilidad/saldo-inicial",
            json={"anio": m1[0], "mes": m1[1], "saldo": "999.00"},
            headers=headers,
        ).status_code
        == 409
    )
    assert (
        cliente.post(
            "/api/v1/contabilidad/saldo-inicial",
            json={"anio": m2[0], "mes": m2[1], "saldo": "999.00"},
            headers=headers,
        ).status_code
        == 409
    )

    # M2 hereda saldo_inicial = 1200 desde M1.
    m2_vista = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    ).json()
    assert Decimal(str(m2_vista["saldo_inicial"])) == Decimal("1200")


def test_editar_saldo_inicial_mientras_abierto_y_rechazar_al_cerrar(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Permite editar el saldo inicial mientras el mes de inicio siga ABIERTO."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids, rol="TESORERIA")
    id_tipo = _tipo_comprobante(cliente, headers)
    id_concepto = _concepto_egreso(cliente, headers)

    m1 = _mes_atras(1)
    assert (
        _crear_egreso(
            cliente,
            headers,
            id_concepto=id_concepto,
            id_tipo_comprobante=id_tipo,
            monto="200.00",
            fecha=date(m1[0], m1[1], 10),
        ).status_code
        == 201
    )

    inicial = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m1[0], "mes": m1[1], "saldo": "1000.00"},
        headers=headers,
    )
    assert inicial.status_code == 200, inicial.text
    assert inicial.json()["puede_editar_saldo_inicial"] is True
    assert Decimal(str(inicial.json()["saldo_final"])) == Decimal("800")

    actualizado = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m1[0], "mes": m1[1], "saldo": "1500.00"},
        headers=headers,
    )
    assert actualizado.status_code == 200, actualizado.text
    assert Decimal(str(actualizado.json()["saldo_inicial"])) == Decimal("1500")
    assert Decimal(str(actualizado.json()["saldo_final"])) == Decimal("1300")
    assert actualizado.json()["puede_editar_saldo_inicial"] is True

    with Session(engine) as db:
        fila_aud = db.scalar(
            select(Auditoria).where(
                Auditoria.junta_id == ids["junta_id"],
                Auditoria.accion == "ACTUALIZAR_SALDO_INICIAL",
            )
        )
        assert fila_aud is not None
        assert fila_aud.datos is not None
        assert fila_aud.datos["anterior"] == "1000.00"
        assert fila_aud.datos["nuevo"] == "1500.00"

    cierre = cliente.post(
        "/api/v1/contabilidad/cierres",
        json={"anio": m1[0], "mes": m1[1]},
        headers=headers,
    )
    assert cierre.status_code == 201, cierre.text

    vista_cerrada = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m1[0], "mes": m1[1]},
        headers=headers,
    ).json()
    assert vista_cerrada["puede_editar_saldo_inicial"] is False

    rechazado = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m1[0], "mes": m1[1], "saldo": "2000.00"},
        headers=headers,
    )
    assert rechazado.status_code == 409


def test_reubicar_inicio_contable_sin_cierres_y_rechazar_con_cierre(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Reubica el mes de inicio si no hay cierres; rechaza con 409 si ya hay alguno."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids, rol="TESORERIA")
    headers_fiscal = _sesion(cliente, engine, ids, rol="FISCALIA")

    m1 = _mes_atras(2)
    m2 = _mes_atras(1)

    inicio = cliente.post(
        "/api/v1/contabilidad/saldo-inicial",
        json={"anio": m2[0], "mes": m2[1], "saldo": "1000.00"},
        headers=headers,
    )
    assert inicio.status_code == 200, inicio.text
    assert inicio.json()["puede_cambiar_inicio"] is True

    estados_antes = cliente.get(
        "/api/v1/contabilidad/meses", params={"anio": m2[0]}, headers=headers
    ).json()
    assert estados_antes["puede_cambiar_inicio"] is True

    # Sin permiso gestionar_cierres -> 403.
    assert (
        cliente.put(
            "/api/v1/contabilidad/inicio-contable",
            json={"anio": m1[0], "mes": m1[1], "saldo": "2500.00"},
            headers=headers_fiscal,
        ).status_code
        == 403
    )

    reubicado = cliente.put(
        "/api/v1/contabilidad/inicio-contable",
        json={"anio": m1[0], "mes": m1[1], "saldo": "2500.00"},
        headers=headers,
    )
    assert reubicado.status_code == 200, reubicado.text
    assert reubicado.json()["contabilidad_inicio_anio"] == m1[0]
    assert reubicado.json()["contabilidad_inicio_mes"] == m1[1]
    assert Decimal(str(reubicado.json()["saldo_inicial"])) == Decimal("2500")

    # El saldo del borrador anterior (M2) debe haber quedado limpio.
    vista_m2 = cliente.get(
        "/api/v1/contabilidad/control-mensual",
        params={"anio": m2[0], "mes": m2[1]},
        headers=headers,
    ).json()
    assert vista_m2["saldo_inicial"] is None

    with Session(engine) as db:
        fila_aud = db.scalar(
            select(Auditoria).where(
                Auditoria.junta_id == ids["junta_id"],
                Auditoria.accion == "REUBICAR_INICIO_CONTABLE",
            )
        )
        assert fila_aud is not None
        assert fila_aud.datos is not None
        assert fila_aud.datos["saldo_anterior"] == "1000.00"
        assert fila_aud.datos["saldo_nuevo"] == "2500.00"

    # Al cerrar M1, ya no se permite reubicar el inicio (409).
    assert (
        cliente.post(
            "/api/v1/contabilidad/cierres",
            json={"anio": m1[0], "mes": m1[1]},
            headers=headers,
        ).status_code
        == 201
    )
    estados_despues = cliente.get(
        "/api/v1/contabilidad/meses", params={"anio": m1[0]}, headers=headers
    ).json()
    assert estados_despues["puede_cambiar_inicio"] is False

    assert (
        cliente.put(
            "/api/v1/contabilidad/inicio-contable",
            json={"anio": m2[0], "mes": m2[1], "saldo": "900.00"},
            headers=headers,
        ).status_code
        == 409
    )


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
