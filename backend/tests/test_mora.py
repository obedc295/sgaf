"""Pruebas de mora y estado de cuenta: CU-04, RF-05, RF-13 (Fase 08).

Corren contra PostgreSQL real con la API completa (TestClient). Cada prueba
crea su propia junta para que los totales del listado no dependan de los
datos que dejan las demás pruebas (los endpoints confirman, sin rollback).

El parámetro `datos_base` solo garantiza que roles, catálogos y permisos
estén sembrados antes de crear la junta propia.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.main import app
from app.models import (
    Configuracion,
    EstadoPegue,
    Junta,
    Lugar,
    Persona,
    Rol,
    Usuario,
    UsuarioJunta,
)

HOY = date.today()


def _sufijo() -> str:
    return uuid4().hex[:10]


def _mes_atras(n: int) -> tuple[int, int]:
    """Año/mes de hace `n` meses (se salta el año si hace falta)."""
    total = HOY.year * 12 + (HOY.month - 1) - n
    return total // 12, total % 12 + 1


@pytest.fixture
def cliente() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _junta_propia(engine: Engine) -> dict[str, int]:
    """Junta aislada con lugar, persona y estado ACTIVO (catálogo global)."""
    with Session(engine) as db:
        junta = Junta(
            nombre=f"Junta Mora {_sufijo()}",
            codigo=f"MORA{_sufijo()[:8].upper()}",
            estado="ACTIVA",
        )
        db.add(junta)
        db.flush()
        lugar = Lugar(
            junta_id=junta.id_junta,
            ubicacion=f"Sector Mora {_sufijo()[:4]}",
            tipo_lugar="SECTOR",
        )
        persona = Persona(
            junta_id=junta.id_junta,
            nombre_completo=f"Titular Mora {_sufijo()}",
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
    nombre = f"mora_{_sufijo()}"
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


def _alta(cliente: TestClient, headers: dict[str, str], *, id_lugar: int) -> dict:
    """Alta de abonado: conexión de L 1500 y 3 personas (mensualidad L 130)."""
    cuerpo = {
        "nombre_completo": f"Abonado Mora {_sufijo()}",
        "identidad": f"08{_sufijo()}",
        "num_personas": 3,
        "id_lugar": id_lugar,
        "costo_conexion": "1500.00",
        "fecha_instalacion": "2026-01-15",
    }
    respuesta = cliente.post("/api/v1/abonados", json=cuerpo, headers=headers)
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


def _id_pegue(datos: dict) -> int:
    return datos["conexiones"][0]["id_pegue"]


def _crear_tarifa(cliente: TestClient, headers: dict[str, str]) -> None:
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


def _generar(cliente: TestClient, headers: dict[str, str], anio: int, mes: int) -> dict:
    respuesta = cliente.post(
        "/api/v1/mensualidades/generar", json={"anio": anio, "mes": mes}, headers=headers
    )
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


def _cobrar_mes(
    cliente: TestClient, headers: dict[str, str], id_pegue: int, anio: int, mes: int
) -> dict:
    """Cobra el mes indicado de la conexión (fecha de hoy, mes abierto)."""
    vista = cliente.get("/api/v1/cobros/pendientes", params={"id_pegue": id_pegue}, headers=headers)
    assert vista.status_code == 200, vista.text
    periodo = next(
        (p for p in vista.json()["pendientes"] if p["anio"] == anio and p["mes"] == mes),
        None,
    )
    assert periodo is not None, f"no hay mensualidad pendiente de {anio}-{mes}"
    respuesta = cliente.post(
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
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


def _configurar_umbral(engine: Engine, junta_id: int, valor: str) -> None:
    """Deja un solo umbral para la junta (upsert: no acumula filas)."""
    with Session(engine) as db:
        db.execute(
            delete(Configuracion).where(
                Configuracion.junta_id == junta_id,
                Configuracion.clave == "mora_meses_vencidos",
            )
        )
        db.add(
            Configuracion(
                junta_id=junta_id, clave="mora_meses_vencidos", valor=valor, descripcion="prueba"
            )
        )
        db.commit()


def _fila_de(listado: dict, id_pegue: int) -> dict | None:
    return next((f for f in listado["items"] if f["id_pegue"] == id_pegue), None)


# ------------------------------------------------------------- listado mora


def test_listado_de_morosos_usa_el_umbral_configurable(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Dos meses vencidos = moroso con el defecto (2); con umbral 3, al día.

    El mes en curso todavía no vence: no suma meses vencidos (CU-04 paso 3).
    """
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    _crear_tarifa(cliente, headers)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids["id_lugar"]))

    for n in (1, 2):
        anio, mes = _mes_atras(n)
        _generar(cliente, headers, anio, mes)
    # Mes en curso: generado pero aún no vence (no suma meses vencidos).
    _generar(cliente, headers, HOY.year, HOY.month)

    listado = cliente.get("/api/v1/morosos", params={"por_pagina": 100}, headers=headers)
    assert listado.status_code == 200, listado.text
    datos = listado.json()
    assert datos["umbral_meses"] == 2
    assert datos["periodo_actual"]

    fila = _fila_de(datos, id_pegue)
    assert fila is not None, "la conexión generada debe aparecer en el listado"
    assert fila["estado"] == "MOROSO"
    assert fila["meses_vencidos"] == 2
    # Tres mensualidades sin pagar (2 vencidas + la del mes en curso).
    assert Decimal(str(fila["monto_adeudado"])) == Decimal("390")
    assert fila["clave"] and fila["clave"].startswith("A-")
    assert fila["titular"]["nombre_completo"]
    assert datos["total"] == 1
    assert datos["total_morosos"] == 1
    assert Decimal(str(datos["total_adeudado"])) == Decimal("390")

    # Umbral configurable por junta (D-049): con 3, deja de ser moroso.
    _configurar_umbral(engine, ids["junta_id"], "3")
    con_umbral = cliente.get("/api/v1/morosos", params={"por_pagina": 100}, headers=headers)
    assert con_umbral.status_code == 200, con_umbral.text
    datos3 = con_umbral.json()
    assert datos3["umbral_meses"] == 3
    fila3 = _fila_de(datos3, id_pegue)
    assert fila3 is not None and fila3["estado"] == "AL_DIA"
    assert datos3["total_morosos"] == 0

    # Filtros: por estado y por mínimo de meses vencidos.
    morosos = cliente.get(
        "/api/v1/morosos", params={"estado": "MOROSO", "por_pagina": 100}, headers=headers
    ).json()
    assert _fila_de(morosos, id_pegue) is None
    al_dia = cliente.get(
        "/api/v1/morosos", params={"estado": "AL_DIA", "por_pagina": 100}, headers=headers
    ).json()
    assert _fila_de(al_dia, id_pegue) is not None
    tres = cliente.get(
        "/api/v1/morosos", params={"min_meses_vencidos": 3, "por_pagina": 100}, headers=headers
    ).json()
    assert _fila_de(tres, id_pegue) is None

    invalido = cliente.get("/api/v1/morosos", params={"estado": "NADA"}, headers=headers)
    assert invalido.status_code == 400


# ------------------------------------------------------------ estado de cuenta


def test_estado_de_cuenta_muestra_cuadricula_titulares_y_saldo(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Pagadas con fecha y recibo, pendientes en blanco, historial y saldo."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    _crear_tarifa(cliente, headers)
    datos_alta = _alta(cliente, headers, id_lugar=ids["id_lugar"])
    id_pegue = _id_pegue(datos_alta)

    # Tarea en especie de L 500 → saldo de conexión L 1000.
    tarea = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/tareas",
        json={
            "descripcion": "Tarea de prueba",
            "valor_equivalente": "500.00",
            "fecha": HOY.isoformat(),
        },
        headers=headers,
    )
    assert tarea.status_code == 201, tarea.text

    pagado = _mes_atras(1)
    vencidos = [_mes_atras(2), _mes_atras(3)]
    actual = (HOY.year, HOY.month)
    # Cuatro mensualidades: una cobierta, dos vencidas y la del mes en curso.
    generados = [pagado, *vencidos, actual]
    for anio, mes in generados:
        _generar(cliente, headers, anio, mes)
    recibo = _cobrar_mes(cliente, headers, id_pegue, *pagado)
    assert recibo["recibo"]["numero"] >= 1

    # Cambio de titular: el anterior queda en el historial (RF-04).
    cambio = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/titular",
        json={
            "id_persona": ids["id_persona"],
            "fecha": HOY.isoformat(),
            "motivo": "Venta de la casa",
        },
        headers=headers,
    )
    assert cambio.status_code == 200, cambio.text

    anio = pagado[0]
    respuesta = cliente.get(
        "/api/v1/estado-cuenta",
        params={"id_pegue": id_pegue, "anio": anio},
        headers=headers,
    )
    assert respuesta.status_code == 200, respuesta.text
    ec = respuesta.json()

    assert ec["clave"] == f"A-{ids['id_persona']:05d}"
    assert ec["estado"] == "MOROSO"
    assert ec["umbral_meses"] == 2
    assert Decimal(str(ec["saldo_conexion"])) == Decimal("1000")
    assert len(ec["tareas"]) == 1
    assert ec["cortes"] == []

    por_mes = {m["mes"]: m for m in ec["meses"]}
    assert len(ec["meses"]) == 12
    # Mes cobrado: con fecha, monto y número de recibo.
    m_pagado = por_mes[pagado[1]]
    assert m_pagado["estado"] == "PAGADA"
    assert m_pagado["fecha_pago"] == HOY.isoformat()
    assert m_pagado["numero_recibo"] == recibo["recibo"]["numero"]
    assert Decimal(str(m_pagado["monto"])) == Decimal("130")

    # Los meses generados de este año: pendientes con monto; el resto, en blanco.
    del_anio = {mes for a, mes in generados if a == anio}
    for _, mes in [*vencidos, actual]:
        if mes in del_anio and mes != pagado[1]:
            assert por_mes[mes]["estado"] == "PENDIENTE"
            assert Decimal(str(por_mes[mes]["monto"])) == Decimal("130")
    assert all(por_mes[m]["estado"] == "SIN_GENERAR" for m in range(1, 13) if m not in del_anio)

    resumen = ec["resumen"]
    assert Decimal(str(resumen["pagado_en_anio"])) == Decimal("130")
    assert Decimal(str(resumen["pendiente_en_anio"])) == Decimal(130) * (len(del_anio) - 1)
    # Tres mensualidades sin pagar en total (incluye las de otro año).
    assert Decimal(str(resumen["adeudado_total"])) == Decimal("390")
    assert resumen["meses_vencidos"] == 2
    assert resumen["ultimo_mes_pagado"] == {"anio": pagado[0], "mes": pagado[1]}

    assert len(ec["titulares"]) == 2
    vigentes = [t for t in ec["titulares"] if t["vigente"]]
    assert len(vigentes) == 1
    assert vigentes[0]["persona"]["id_persona"] == ids["id_persona"]
    assert any(not t["vigente"] for t in ec["titulares"])

    # Una conexión de otra junta no se puede consultar (aislamiento D-020).
    ids_b = _junta_propia(engine)
    headers_b = _sesion(cliente, engine, ids_b)
    ajena = cliente.get(
        "/api/v1/estado-cuenta",
        params={"id_pegue": id_pegue, "anio": HOY.year},
        headers=headers_b,
    )
    assert ajena.status_code == 404


# ---------------------------------------------------------------- anulación


def test_anulacion_de_ingreso_devuelve_las_mensualidades(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """CU-03 2d: anula con motivo, conserva el ingreso y libera los meses."""
    ids = _junta_propia(engine)
    headers = _sesion(cliente, engine, ids)
    _crear_tarifa(cliente, headers)
    id_pegue = _id_pegue(_alta(cliente, headers, id_lugar=ids["id_lugar"]))

    anio, mes = _mes_atras(1)
    _generar(cliente, headers, anio, mes)
    cobro = _cobrar_mes(cliente, headers, id_pegue, anio, mes)
    id_ingreso = cobro["ingreso"]["id_ingreso"]
    id_recibo = cobro["recibo"]["id_recibo"]

    # FISCALÍA consulta pero no anula (permiso `anular_ingresos`).
    headers_fiscal = _sesion(cliente, engine, ids, rol="FISCALIA")
    denegado = cliente.post(
        f"/api/v1/ingresos/{id_ingreso}/anular",
        json={"motivo": "Registrado por error"},
        headers=headers_fiscal,
    )
    assert denegado.status_code == 403

    # Motivo obligatorio (mínimo 3 caracteres).
    corto = cliente.post(
        f"/api/v1/ingresos/{id_ingreso}/anular", json={"motivo": "x"}, headers=headers
    )
    assert corto.status_code == 422

    anulado = cliente.post(
        f"/api/v1/ingresos/{id_ingreso}/anular",
        json={"motivo": "Pago duplicado, se reintegra."},
        headers=headers,
    )
    assert anulado.status_code == 200, anulado.text
    resultado = anulado.json()
    assert resultado["mensualidades_liberadas"] == 1
    assert resultado["anulado_en"]
    assert resultado["motivo_anulacion"] == "Pago duplicado, se reintegra."

    # No se borra nada: el recibo sigue y queda marcado como anulado.
    recibo = cliente.get(f"/api/v1/recibos/{id_recibo}", headers=headers)
    assert recibo.status_code == 200, recibo.text
    assert recibo.json()["anulado"] is True
    assert recibo.json()["motivo_anulacion"] == "Pago duplicado, se reintegra."

    # El mes vuelve a pendiente y la mora lo vuelve a contar.
    ec = cliente.get(
        "/api/v1/estado-cuenta",
        params={"id_pegue": id_pegue, "anio": anio},
        headers=headers,
    ).json()
    assert {m["mes"]: m["estado"] for m in ec["meses"]}[mes] == "PENDIENTE"
    assert Decimal(str(ec["resumen"]["pagado_en_anio"])) == Decimal("0")
    assert Decimal(str(ec["resumen"]["adeudado_total"])) == Decimal("130")
    assert ec["resumen"]["meses_vencidos"] == 1
    # La anulación libera el pago: no queda último mes pagado.
    assert ec["resumen"]["ultimo_mes_pagado"] is None

    # Segunda anulación: 409 (ya anulado).
    repetido = cliente.post(
        f"/api/v1/ingresos/{id_ingreso}/anular",
        json={"motivo": "Otra vez por error"},
        headers=headers,
    )
    assert repetido.status_code == 409


# ------------------------------------------------- corte, filtros y aislamiento


def test_corte_manda_sobre_la_mora_y_cada_junta_ve_lo_suyo(
    cliente: TestClient,
    engine: Engine,
    datos_base: dict[str, dict[str, int]],
) -> None:
    """Cortada gana sobre moroso; el listado nunca mezcla juntas."""
    ids_a = _junta_propia(engine)
    headers_a = _sesion(cliente, engine, ids_a)
    _crear_tarifa(cliente, headers_a)
    id_pegue_a = _id_pegue(_alta(cliente, headers_a, id_lugar=ids_a["id_lugar"]))

    ids_b = _junta_propia(engine)
    headers_b = _sesion(cliente, engine, ids_b)
    _crear_tarifa(cliente, headers_b)
    id_pegue_b = _id_pegue(_alta(cliente, headers_b, id_lugar=ids_b["id_lugar"]))

    # Ambas juntas generan y no pagan: las dos quedan vencidas.
    for headers in (headers_a, headers_b):
        for n in (1, 2):
            anio, mes = _mes_atras(n)
            _generar(cliente, headers, anio, mes)

    # La junta A corta su conexión: pasa a CORTADA (gana sobre MOROSO).
    corte = cliente.post(
        f"/api/v1/conexiones/{id_pegue_a}/corte",
        json={"fecha": HOY.isoformat(), "motivo": "Impago prolongado"},
        headers=headers_a,
    )
    assert corte.status_code == 200, corte.text

    listado_a = cliente.get("/api/v1/morosos", params={"por_pagina": 100}, headers=headers_a).json()
    assert listado_a["total"] == 1
    fila_a = _fila_de(listado_a, id_pegue_a)
    assert fila_a is not None and fila_a["estado"] == "CORTADA"
    assert _fila_de(listado_a, id_pegue_b) is None

    cortadas = cliente.get(
        "/api/v1/morosos", params={"estado": "CORTADA", "por_pagina": 100}, headers=headers_a
    ).json()
    assert _fila_de(cortadas, id_pegue_a) is not None

    # La junta B no ve la conexión ni el estado de cuenta de la junta A.
    listado_b = cliente.get("/api/v1/morosos", params={"por_pagina": 100}, headers=headers_b).json()
    assert listado_b["total"] == 1
    assert _fila_de(listado_b, id_pegue_b) is not None
    assert _fila_de(listado_b, id_pegue_a) is None
    ajeno = cliente.get(
        "/api/v1/estado-cuenta",
        params={"id_pegue": id_pegue_a, "anio": HOY.year},
        headers=headers_b,
    )
    assert ajeno.status_code == 404
