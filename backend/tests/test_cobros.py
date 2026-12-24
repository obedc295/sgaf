"""Pruebas de cobros: tarifas, mensualidades, cobro y recibos (Fase 07).

CU-03 del informe. Corren contra PostgreSQL real con la API completa
(TestClient). Los datos se crean únicos por prueba porque los endpoints
confirman (no hay rollback entre pruebas); los PDF se guardan en un
directorio temporal fuera del repositorio (D-021).
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.main import app
from app.models import Concepto, Rol, Usuario, UsuarioJunta

HOY = "2026-12-15"
ANIO, MES = 2026, 10


def _sufijo() -> str:
    return uuid4().hex[:10]


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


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
    nombre = f"cob_{_sufijo()}"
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


def _alta(
    cliente: TestClient,
    headers: dict[str, str],
    *,
    id_lugar: int,
    fecha_instalacion: str | None = "2026-01-15",
) -> dict:
    """Alta de abonado con conexión de costo L 1500 y 3 personas."""
    cuerpo = {
        "nombre_completo": f"Abonado {_sufijo()}",
        "identidad": f"08{_sufijo()}",
        "num_personas": 3,
        "id_lugar": id_lugar,
        "costo_conexion": "1500.00",
        "fecha_instalacion": fecha_instalacion,
    }
    respuesta = cliente.post("/api/v1/abonados", json=cuerpo, headers=headers)
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


def _id_pegue(datos: dict) -> int:
    return datos["conexiones"][0]["id_pegue"]


def _crear_tarifa(cliente: TestClient, headers: dict[str, str]) -> dict:
    """Tarifa vigente: L 100 de base + L 10 por persona → L 130 con 3."""
    respuesta = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Tarifa {_sufijo()}",
            "cargo_base": "100.00",
            "valor_x_persona": "10.00",
            "vigente_desde": "2026-01-01",
        },
        headers=headers,
    )
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


# ------------------------------------------------------ flujo completo (S1)


def test_generar_cobrar_y_recibo_con_pdf(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Genera el período, cobra dos meses (uno + adelantado) y emite el PDF."""
    headers = _sesion(cliente, engine, ids_junta_a)
    _crear_tarifa(cliente, headers)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))

    # 2a: preview y alta de mensualidades (monto congelado 100 + 10×3 = 130)
    preview = cliente.post(
        "/api/v1/mensualidades/generar/preview", json={"anio": ANIO, "mes": MES}, headers=headers
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["a_crear"] >= 1

    alta = cliente.post(
        "/api/v1/mensualidades/generar", json={"anio": ANIO, "mes": MES}, headers=headers
    )
    assert alta.status_code == 201, alta.text
    assert alta.json()["creadas"] == preview.json()["a_crear"]

    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    )
    assert pendientes.status_code == 200, pendientes.text
    vista = pendientes.json()
    assert vista["ultimo_mes_pagado"] is None
    periodo = next(p for p in vista["pendientes"] if p["anio"] == ANIO and p["mes"] == MES)
    assert Decimal(str(periodo["monto"])) == Decimal("130")

    # El total lo recalcula el servidor con la tarifa vigente.
    cuerpo = {
        "id_pegue": id_pegue,
        "mensualidades": [periodo["id_mensualidad"]],
        "adelantados": 1,
        "nombre_pagador": "Maria Lopez",
        "fecha": HOY,
    }
    calculo = cliente.post("/api/v1/cobros/preview", json=cuerpo, headers=headers)
    assert calculo.status_code == 200, calculo.text
    assert Decimal(str(calculo.json()["total"])) == Decimal("260")

    cobro = cliente.post("/api/v1/cobros", json=cuerpo, headers=headers)
    assert cobro.status_code == 201, cobro.text
    resultado = cobro.json()
    assert Decimal(str(resultado["ingreso"]["monto"])) == Decimal("260")
    assert resultado["recibo"]["numero"] >= 1
    assert resultado["archivo_disponible"] is True
    assert len(resultado["recibo"]["mensualidades"]) == 2  # mes cobrado + adelantado

    # Los meses ya no aparecen como pendientes.
    vista2 = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()
    assert all(not (p["anio"] == ANIO and p["mes"] == MES) for p in vista2["pendientes"])
    # Último mes pagado: el adelantado (MES + 1) queda ligado al ingreso.
    assert vista2["ultimo_mes_pagado"] == {"anio": ANIO, "mes": MES + 1}

    # Recibo: detalle, búsqueda y descarga del PDF (RF-07, RF-17).
    id_recibo = resultado["recibo"]["id_recibo"]
    ficha = cliente.get(f"/api/v1/recibos/{id_recibo}", headers=headers)
    assert ficha.status_code == 200, ficha.text
    assert ficha.json()["archivo_disponible"] is True

    listado = cliente.get("/api/v1/recibos", params={"q": "Maria Lopez"}, headers=headers)
    assert listado.status_code == 200, listado.text
    assert any(f["id_recibo"] == id_recibo for f in listado.json()["items"])

    archivo = cliente.get(f"/api/v1/recibos/{id_recibo}/archivo", headers=headers)
    assert archivo.status_code == 200, archivo.text
    assert archivo.headers["content-type"] == "application/pdf"
    assert archivo.content.startswith(b"%PDF")

    reintento = cliente.post(f"/api/v1/recibos/{id_recibo}/archivo", headers=headers)
    assert reintento.status_code == 200, reintento.text
    assert reintento.json()["archivo_disponible"] is True

    # Un segundo cobro del mismo mes rechaza (409), sin pagos parciales.
    repetido = cliente.post("/api/v1/cobros", json=cuerpo, headers=headers)
    assert repetido.status_code == 409, repetido.text


def test_cobro_rechaza_ids_de_otra_conexion(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Una mensualidad ajena a la conexión del cobro no se puede usar."""
    headers = _sesion(cliente, engine, ids_junta_a)
    _crear_tarifa(cliente, headers)
    id_pegue_1 = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))
    id_pegue_2 = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))

    cliente.post("/api/v1/mensualidades/generar", json={"anio": ANIO, "mes": MES}, headers=headers)
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue_2}, headers=headers
    ).json()
    ajeno = pendientes["pendientes"][0]["id_mensualidad"]

    respuesta = cliente.post(
        "/api/v1/cobros",
        json={
            "id_pegue": id_pegue_1,
            "mensualidades": [ajeno],
            "adelantados": 0,
            "nombre_pagador": "Otro Pagador",
            "fecha": HOY,
        },
        headers=headers,
    )
    assert respuesta.status_code == 400, respuesta.text
    assert id_pegue_1 != id_pegue_2


# ------------------------------------------- 2b conexión y 2c tareas en especie


def test_cobro_de_conexion_y_tarea_respetan_el_saldo(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """2b y 2c: el efectivo queda limitado al saldo; la tarea lo reduce."""
    headers = _sesion(cliente, engine, ids_junta_a)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))

    with Session(engine) as db:
        concepto = db.scalar(
            select(Concepto).where(Concepto.nombre == "Conexión (pago en efectivo)")
        )
        assert concepto is not None
        id_concepto = concepto.id_concepto

    # 2c: tarea en especie de L 500 → saldo 1500 − 500 = 1000
    tarea = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/tareas",
        json={
            "descripcion": "Materiales para instalación",
            "valor_equivalente": "500.00",
            "fecha": HOY,
        },
        headers=headers,
    )
    assert tarea.status_code == 201, tarea.text
    assert Decimal(str(tarea.json()["saldo_conexion"])) == Decimal("1000")

    # 2b: cobrar más que el saldo rechaza; el tope sí se respeta.
    excedido = cliente.post(
        "/api/v1/cobros/conexion",
        json={
            "id_pegue": id_pegue,
            "id_concepto": id_concepto,
            "monto": "1500.00",
            "nombre_pagador": "Juan Pérez",
            "fecha": HOY,
        },
        headers=headers,
    )
    assert excedido.status_code == 400, excedido.text

    valido = cliente.post(
        "/api/v1/cobros/conexion",
        json={
            "id_pegue": id_pegue,
            "id_concepto": id_concepto,
            "monto": "1000.00",
            "nombre_pagador": "Juan Pérez",
            "fecha": HOY,
        },
        headers=headers,
    )
    assert valido.status_code == 201, valido.text
    assert Decimal(str(valido.json()["ingreso"]["monto"])) == Decimal("1000")
    assert valido.json()["archivo_disponible"] is True

    # Saldo agotado: ni efectivo ni más tareas.
    assert Decimal(str(valido.json()["recibo"]["monto"])) == Decimal("1000")
    sin_saldo = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/tareas",
        json={"descripcion": "Otra tarea", "valor_equivalente": "1.00", "fecha": HOY},
        headers=headers,
    )
    assert sin_saldo.status_code == 400, sin_saldo.text


# ------------------------------------------------------- aislamiento y permisos


def test_aislamiento_por_junta_y_permisos_de_recibos(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """Nadie ve recibos o cobros de otra junta; FISCALÍA solo consulta."""
    headers_a = _sesion(cliente, engine, ids_junta_a)
    descripcion = f"Tarifa {_sufijo()}"
    respuesta = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": descripcion,
            "cargo_base": "100.00",
            "valor_x_persona": "0.00",
            "vigente_desde": "2026-01-01",
        },
        headers=headers_a,
    )
    assert respuesta.status_code == 201, respuesta.text
    id_pegue = _id_pegue(_alta(cliente, headers_a, id_lugar=ids_junta_a["id_lugar"]))
    cliente.post(
        "/api/v1/mensualidades/generar", json={"anio": ANIO, "mes": MES}, headers=headers_a
    )
    periodo = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers_a
    ).json()["pendientes"][0]
    cobro = cliente.post(
        "/api/v1/cobros",
        json={
            "id_pegue": id_pegue,
            "mensualidades": [periodo["id_mensualidad"]],
            "adelantados": 0,
            "nombre_pagador": "Delia Cruz",
            "fecha": HOY,
        },
        headers=headers_a,
    )
    assert cobro.status_code == 201, cobro.text
    id_recibo = cobro.json()["recibo"]["id_recibo"]

    # Junta B: el recibo, el archivo y los pendientes de la junta A son 404.
    headers_b = _sesion(cliente, engine, ids_junta_b)
    assert cliente.get(f"/api/v1/recibos/{id_recibo}", headers=headers_b).status_code == 404
    assert cliente.get(f"/api/v1/recibos/{id_recibo}/archivo", headers=headers_b).status_code == 404
    assert (
        cliente.get(
            "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers_b
        ).status_code
        == 404
    )
    tarifas_b = cliente.get("/api/v1/tarifas", headers=headers_b)
    assert tarifas_b.status_code == 200, tarifas_b.text
    assert all(t["descripcion"] != descripcion for t in tarifas_b.json())

    # FISCALÍA (ver_estado_cuenta) consulta recibos pero no cobra.
    headers_fiscal = _sesion(cliente, engine, ids_junta_a, rol="FISCALIA")
    listado = cliente.get("/api/v1/recibos", headers=headers_fiscal)
    assert listado.status_code == 200, listado.text
    assert any(f["id_recibo"] == id_recibo for f in listado.json()["items"])
    assert (
        cliente.post(
            "/api/v1/cobros",
            json={
                "id_pegue": id_pegue,
                "mensualidades": [],
                "adelantados": 0,
                "nombre_pagador": "Sin Permiso",
                "fecha": HOY,
            },
            headers=headers_fiscal,
        ).status_code
        == 403
    )
    assert (
        cliente.post(
            "/api/v1/tarifas",
            json={
                "descripcion": "No debería guardarse",
                "cargo_base": "1.00",
                "valor_x_persona": "0.00",
                "vigente_desde": "2026-01-01",
            },
            headers=headers_fiscal,
        ).status_code
        == 403
    )


# ---------------------------------------------- reglas de negocio (Fase 07)


def test_tarifa_historica_y_pegue_sin_personas(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """1. Usa la tarifa vigente en la fecha del período (no la de hoy).
    2. Si num_personas es None:
       - Con tarifa fija (valor_x_persona = 0): sí genera el cargo base y mantiene NULL.
       - Con tarifa por persona (> 0): salta el pegue y suma 1 a sin_personas.
    """
    from app.models import Pegue

    headers = _sesion(cliente, engine, ids_junta_a)

    # Creamos una conexión normal (con 3 personas) y luego le ponemos NULL directo en BD
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))
    with Session(engine) as db:
        pegue = db.get(Pegue, id_pegue)
        assert pegue is not None
        pegue.num_personas = None
        db.commit()

    # Tarifa 1 (desde enero 2026): cargo fijo L 100.00, sin cobro por persona
    t1 = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Fija 2026 {_sufijo()}",
            "cargo_base": "100.00",
            "valor_x_persona": "0.00",
            "vigente_desde": "2026-01-01",
        },
        headers=headers,
    )
    assert t1.status_code == 201, t1.text

    # Tarifa 2 (desde noviembre 2026): desactiva la Tarifa 1 y SÍ cobra por persona.
    # Solo se crean tarifas futuras permitidas; lo prohibido es generar meses futuros.
    t2 = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Variable noviembre {_sufijo()}",
            "cargo_base": "120.00",
            "valor_x_persona": "15.00",
            "vigente_desde": "2026-11-01",
        },
        headers=headers,
    )
    assert t2.status_code == 201, t2.text

    # CASO A: Generar octubre 2026 -> usa la tarifa vigente en la fecha del
    # período (Tarifa 1), no la de hoy (Tarifa 2, desde noviembre).
    # Aunque num_personas sea NULL, NO debe saltarlo.
    gen_2026 = cliente.post(
        "/api/v1/mensualidades/generar", json={"anio": 2026, "mes": 10}, headers=headers
    )
    assert gen_2026.status_code == 201, gen_2026.text
    assert gen_2026.json()["creadas"] >= 1

    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    oct_2026 = next(p for p in pendientes if p["anio"] == 2026 and p["mes"] == 10)
    assert Decimal(str(oct_2026["monto"])) == Decimal("100.00")

    # Confirmamos en BD que NO se sobrescribió num_personas con 0
    with Session(engine) as db:
        pegue_bd = db.get(Pegue, id_pegue)
        assert pegue_bd is not None
        assert pegue_bd.num_personas is None

    # CASO B: Generar noviembre 2026 -> usa la Tarifa 2 (cobra por persona).
    # Como num_personas sigue siendo NULL, SÍ debe saltarlo y contarlo en sin_personas.
    gen_nov = cliente.post(
        "/api/v1/mensualidades/generar", json={"anio": 2026, "mes": 11}, headers=headers
    )
    assert gen_nov.status_code == 201, gen_nov.text
    assert gen_nov.json()["sin_personas"] >= 1

    pendientes_2 = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert all(not (p["anio"] == 2026 and p["mes"] == 11) for p in pendientes_2)


def test_adelantados_exigen_todos_los_pendientes_seleccionados(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Con adelantados, ningún pendiente puede quedar fuera de la selección."""
    headers = _sesion(cliente, engine, ids_junta_a)
    _crear_tarifa(cliente, headers)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))
    cliente.post("/api/v1/mensualidades/generar", json={"anio": ANIO, "mes": MES}, headers=headers)

    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert pendientes

    cuerpo = {
        "id_pegue": id_pegue,
        "mensualidades": [],
        "adelantados": 1,
        "nombre_pagador": "Maria Lopez",
        "fecha": HOY,
    }
    rechazo = cliente.post("/api/v1/cobros/preview", json=cuerpo, headers=headers)
    assert rechazo.status_code == 400, rechazo.text
    assert "pendientes" in rechazo.json()["detail"].lower()

    cuerpo["mensualidades"] = [p["id_mensualidad"] for p in pendientes]
    ok = cliente.post("/api/v1/cobros/preview", json=cuerpo, headers=headers)
    assert ok.status_code == 200, ok.text
    assert len(ok.json()["adelantados"]) == 1


def test_adelantados_sin_personas_solo_se_rechaza_con_tarifa_por_persona(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """num_personas NULL: la tarifa fija calcula con la base; la por persona, 400."""
    from app.models import Pegue

    headers = _sesion(cliente, engine, ids_junta_a)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))
    with Session(engine) as db:
        pegue = db.get(Pegue, id_pegue)
        assert pegue is not None
        pegue.num_personas = None
        db.commit()

    # Tarifa fija (creada al final: queda vigente para hoy y para el período).
    # Diciembre 2026 es el mes actual, nunca futuro.
    fija = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Adelantado fijo {_sufijo()}",
            "cargo_base": "100.00",
            "valor_x_persona": "0.00",
            "vigente_desde": "2026-12-01",
        },
        headers=headers,
    )
    assert fija.status_code == 201, fija.text

    cliente.post("/api/v1/mensualidades/generar", json={"anio": 2026, "mes": 12}, headers=headers)
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert pendientes
    assert Decimal(str(pendientes[0]["monto"])) == Decimal("100")

    cuerpo = {
        "id_pegue": id_pegue,
        "mensualidades": [p["id_mensualidad"] for p in pendientes],
        "adelantados": 1,
        "nombre_pagador": "Maria Lopez",
        "fecha": HOY,
    }
    con_fija = cliente.post("/api/v1/cobros/preview", json=cuerpo, headers=headers)
    assert con_fija.status_code == 200, con_fija.text
    assert Decimal(str(con_fija.json()["total"])) == Decimal("200")

    # Ahora la tarifa vigente cobra por persona: sin num_personas, se rechaza.
    por_persona = cliente.post(
        "/api/v1/tarifas",
        json={
            "descripcion": f"Adelantado por persona {_sufijo()}",
            "cargo_base": "100.00",
            "valor_x_persona": "10.00",
            "vigente_desde": "2026-12-01",
        },
        headers=headers,
    )
    assert por_persona.status_code == 201, por_persona.text
    rechazo = cliente.post("/api/v1/cobros/preview", json=cuerpo, headers=headers)
    assert rechazo.status_code == 400, rechazo.text
    assert "personas" in rechazo.json()["detail"].lower()


def test_generar_rechaza_mes_futuro(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Ni el preview ni la generación aceptan un período posterior al actual."""
    headers = _sesion(cliente, engine, ids_junta_a)
    hoy = date.today()
    anio_futuro, mes_futuro = (hoy.year + 1, 1) if hoy.month == 12 else (hoy.year, hoy.month + 1)
    cuerpo = {"anio": anio_futuro, "mes": mes_futuro}

    preview = cliente.post("/api/v1/mensualidades/generar/preview", json=cuerpo, headers=headers)
    assert preview.status_code == 400, preview.text
    assert "futuro" in preview.json()["detail"].lower()

    alta = cliente.post("/api/v1/mensualidades/generar", json=cuerpo, headers=headers)
    assert alta.status_code == 400, alta.text
    assert "futuro" in alta.json()["detail"].lower()


def test_generar_rechaza_fecha_invalida_o_futura(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Valida que fechas inexistentes (ej. 30 de febrero) y futuras con día rechacen con 400."""
    headers = _sesion(cliente, engine, ids_junta_a)

    # Fecha inexistente
    resp = cliente.post(
        "/api/v1/mensualidades/generar/preview",
        json={"anio": 2026, "mes": 2, "dia": 30},
        headers=headers,
    )
    assert resp.status_code == 400

    # Fecha futura explícita
    hoy = date.today()
    resp_futura = cliente.post(
        "/api/v1/mensualidades/generar/preview",
        json={"anio": hoy.year + 1, "mes": 1, "dia": 1},
        headers=headers,
    )
    assert resp_futura.status_code == 400
    assert "futuro" in resp_futura.json()["detail"].lower()


def test_generar_omite_meses_anteriores_a_la_fecha_de_la_conexion(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """No se crean mensualidades anteriores a la fecha de instalación; el mes de alta sí."""
    headers = _sesion(cliente, engine, ids_junta_a)
    _crear_tarifa(cliente, headers)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"]))

    # Antes de la fecha de instalación (2026-01-15): nada que crear.
    preview = cliente.post(
        "/api/v1/mensualidades/generar/preview",
        json={"anio": 2025, "mes": 12},
        headers=headers,
    )
    assert preview.status_code == 200, preview.text
    assert preview.json()["a_crear"] == 0
    assert preview.json()["anteriores_al_alta"] >= 1

    alta = cliente.post(
        "/api/v1/mensualidades/generar",
        json={"anio": 2025, "mes": 12},
        headers=headers,
    )
    assert alta.status_code == 201, alta.text
    assert alta.json()["creadas"] == 0
    assert alta.json()["anteriores_al_alta"] == preview.json()["anteriores_al_alta"]
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert not any(p["anio"] == 2025 and p["mes"] == 12 for p in pendientes)

    # El mes de alta (enero 2026) sí genera la mensualidad de la conexión.
    cliente.post("/api/v1/mensualidades/generar", json={"anio": 2026, "mes": 1}, headers=headers)
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert any(p["anio"] == 2026 and p["mes"] == 1 for p in pendientes)


def test_generar_sin_fecha_instalacion_usa_fecha_de_alta_del_sistema(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Sin fecha_instalacion el límite es creado_en: solo el mes en curso se genera."""
    headers = _sesion(cliente, engine, ids_junta_a)
    _crear_tarifa(cliente, headers)
    id_pegue = _id_pegue(
        _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], fecha_instalacion=None)
    )

    hoy = date.today()
    anio_ant, mes_ant = (hoy.year - 1, 12) if hoy.month == 1 else (hoy.year, hoy.month - 1)

    # Mes anterior al alta en el sistema: excluido.
    alta = cliente.post(
        "/api/v1/mensualidades/generar",
        json={"anio": anio_ant, "mes": mes_ant},
        headers=headers,
    )
    assert alta.status_code == 201, alta.text
    assert alta.json()["anteriores_al_alta"] >= 1
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert not any(p["anio"] == anio_ant and p["mes"] == mes_ant for p in pendientes)

    # Mes de creación del registro (hoy): sí se genera.
    cliente.post(
        "/api/v1/mensualidades/generar",
        json={"anio": hoy.year, "mes": hoy.month},
        headers=headers,
    )
    pendientes = cliente.get(
        "/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers
    ).json()["pendientes"]
    assert any(p["anio"] == hoy.year and p["mes"] == hoy.month for p in pendientes)
