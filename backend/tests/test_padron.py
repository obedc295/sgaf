"""Pruebas del padrón: abonados, conexiones, titulares, cortes y lugares (Fase 06).

CU-02 del informe. Corren contra PostgreSQL real con la API completa
(TestClient). Cada prueba crea datos con nombres/identidades únicos porque
los endpoints confirman (no hay rollback entre pruebas).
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
from app.models import Auditoria, Rol, Usuario, UsuarioJunta

# ------------------------------------------------------------------ fixtures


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
    password: str = "clave_123",
) -> dict[str, str]:
    """Crea un usuario del rol dado, entra y activa la junta; devuelve headers."""
    nombre = f"pad_{_sufijo()}"
    _crear_usuario(engine, nombre=nombre, rol=rol, junta_id=ids["junta_id"], password=password)
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": nombre, "password": password}
    )
    assert respuesta.status_code == 200, respuesta.text
    token = respuesta.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    activada = cliente.post(
        "/api/v1/auth/junta", json={"junta_id": ids["junta_id"]}, headers=headers
    )
    assert activada.status_code == 200, activada.text
    return headers


def _alta(
    cliente: TestClient,
    headers: dict[str, str],
    *,
    id_lugar: int | None,
    **campos: object,
) -> dict:
    """Alta de abonado con valores por defecto únicos."""
    cuerpo = {
        "nombre_completo": f"Abonado {_sufijo()}",
        "identidad": f"08{_sufijo()}",
        "num_personas": 3,
        "id_lugar": id_lugar,
        "costo_conexion": "1500.00",
        "fecha_instalacion": "2026-01-15",
        **campos,
    }
    respuesta = cliente.post("/api/v1/abonados", json=cuerpo, headers=headers)
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


# ------------------------------------------------------------ sesión y alta


def test_requiere_sesion(cliente: TestClient) -> None:
    assert cliente.get("/api/v1/abonados").status_code == 401
    assert cliente.post("/api/v1/abonados", json={"nombre_completo": "x"}).status_code == 401


def test_sin_junta_activa_es_403(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """Con permiso pero sin junta activa el servidor no da contexto."""
    nombre = f"pad_{_sufijo()}"
    _crear_usuario(engine, nombre=nombre, rol="TESORERIA", junta_id=ids_junta_a["junta_id"])
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": nombre, "password": "clave_123"}
    )
    headers = {"Authorization": f"Bearer {respuesta.json()['token']}"}
    assert cliente.get("/api/v1/abonados", headers=headers).status_code == 403


def test_alta_abonado_crea_persona_conexion_y_titular(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])

    assert datos["persona"]["clave"].startswith("A-")
    assert datos["persona"]["nombre_completo"]
    assert len(datos["conexiones"]) == 1
    conexion = datos["conexiones"][0]
    assert conexion["estado"] == "ACTIVO"
    assert conexion["cortada"] is False
    assert conexion["num_personas"] == 3
    assert Decimal(str(conexion["costo_conexion"])) == Decimal("1500")
    assert conexion["titular"]["id_persona"] == datos["persona"]["id_persona"]

    # La clave es el id formateado (D-036) y la ficha se puede consultar.
    id_persona = datos["persona"]["id_persona"]
    assert datos["persona"]["clave"] == f"A-{id_persona:05d}"
    ficha = cliente.get(f"/api/v1/abonados/{id_persona}", headers=headers)
    assert ficha.status_code == 200
    assert ficha.json()["persona"]["clave"] == datos["persona"]["clave"]


def test_alta_con_identidad_duplicada_devuelve_409(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    identidad = f"08{_sufijo()}"
    primero = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], identidad=identidad)
    respuesta = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": f"Otro {_sufijo()}",
            "identidad": identidad,
            "id_lugar": ids_junta_a["id_lugar"],
        },
        headers=headers,
    )
    assert respuesta.status_code == 409
    detalle = respuesta.json()["detail"]
    assert detalle["id_persona"] == primero["persona"]["id_persona"]
    assert detalle["clave"] == primero["persona"]["clave"]


def test_alta_con_nombre_duplicado_pide_confirmacion(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    nombre = f"Dup {_sufijo()}"
    primero = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], nombre_completo=nombre)

    intento = cliente.post(
        "/api/v1/abonados",
        json={"nombre_completo": nombre, "id_lugar": ids_junta_a["id_lugar"]},
        headers=headers,
    )
    assert intento.status_code == 409
    assert "duplicado" in intento.json()["detail"]["mensaje"].lower()

    forzado = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": nombre,
            "id_lugar": ids_junta_a["id_lugar"],
            "forzar_duplicado": True,
        },
        headers=headers,
    )
    assert forzado.status_code == 201
    assert forzado.json()["persona"]["id_persona"] != primero["persona"]["id_persona"]


def test_alta_con_lugar_nuevo_y_padre_de_otra_junta(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    nombre_sector = f"Sector {_sufijo()}"
    datos = _alta(
        cliente,
        headers,
        id_lugar=None,
        lugar_nuevo={
            "ubicacion": nombre_sector,
            "tipo_lugar": "SECTOR",
            "id_lugar_padre": ids_junta_a["id_lugar"],
        },
    )
    assert datos["conexiones"][0]["ubicacion"] == nombre_sector

    respuesta = cliente.post(
        "/api/v1/abonados",
        json={
            "nombre_completo": f"Abonado {_sufijo()}",
            "lugar_nuevo": {
                "ubicacion": f"Sector {_sufijo()}",
                "id_lugar_padre": ids_junta_b["id_lugar"],
            },
        },
        headers=headers,
    )
    assert respuesta.status_code == 404  # el padre pertenece a otra junta


# ------------------------------------------------------- listado y filtros


def test_listado_busca_por_nombre_y_clave(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    nombre = f"Busca {_sufijo()}"
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], nombre_completo=nombre)

    por_nombre = cliente.get("/api/v1/abonados", params={"q": nombre}, headers=headers)
    assert por_nombre.status_code == 200
    cuerpo = por_nombre.json()
    assert cuerpo["total"] == 1
    assert cuerpo["items"][0]["persona"]["nombre_completo"] == nombre
    assert set(cuerpo["totales"]) == {
        "personas",
        "conexiones",
        "activas",
        "cortadas",
        "sin_personas",
    }

    por_clave = cliente.get(
        "/api/v1/abonados", params={"q": datos["persona"]["clave"]}, headers=headers
    )
    assert por_clave.json()["total"] == 1
    assert por_clave.json()["items"][0]["persona"]["id_persona"] == datos["persona"]["id_persona"]


def test_listado_filtros_estado_sin_personas_y_totales(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    nombre = f"Filtro {_sufijo()}"
    datos = _alta(
        cliente,
        headers,
        id_lugar=ids_junta_a["id_lugar"],
        nombre_completo=nombre,
        num_personas=None,
    )
    id_pegue = datos["conexiones"][0]["id_pegue"]

    sin_num = cliente.get(
        "/api/v1/abonados", params={"q": nombre, "sin_personas": True}, headers=headers
    )
    assert sin_num.json()["total"] == 1
    assert sin_num.json()["items"][0]["conexiones"][0]["num_personas"] is None

    con_num = cliente.get(
        "/api/v1/abonados",
        params={"q": nombre, "sin_personas": True, "estado": "ACTIVO"},
        headers=headers,
    )
    assert con_num.json()["items"][0]["conexiones"][0]["estado"] == "ACTIVO"

    # Corte: el filtro `cortado` y el estado CORTADO encuentran la conexión.
    corte = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/corte",
        json={"fecha": "2026-02-01", "motivo": "Impago"},
        headers=headers,
    )
    assert corte.status_code == 200, corte.text
    assert corte.json()["pegue"]["cortada"] is True

    cortadas = cliente.get(
        "/api/v1/abonados", params={"q": nombre, "cortado": True}, headers=headers
    )
    assert cortadas.json()["total"] == 1
    assert cortadas.json()["totales"]["cortadas"] >= 1

    estado_cortado = cliente.get(
        "/api/v1/abonados", params={"q": nombre, "estado": "CORTADO"}, headers=headers
    )
    assert estado_cortado.json()["total"] == 1

    # El corte es un evento: el estado sigue ACTIVO hasta desactivar.
    activas = cliente.get(
        "/api/v1/abonados", params={"q": nombre, "estado": "ACTIVO"}, headers=headers
    )
    assert activas.json()["total"] == 1

    cliente.patch(
        f"/api/v1/conexiones/{id_pegue}",
        json={"estado": "INACTIVO", "confirmar": True},
        headers=headers,
    )
    activas = cliente.get(
        "/api/v1/abonados", params={"q": nombre, "estado": "ACTIVO"}, headers=headers
    )
    assert activas.json()["total"] == 0
    inactivas = cliente.get(
        "/api/v1/abonados", params={"q": nombre, "estado": "INACTIVO"}, headers=headers
    )
    assert inactivas.json()["total"] == 1


def test_listado_por_lugar_y_conexiones(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    nombre = f"Ubica {_sufijo()}"
    _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], nombre_completo=nombre)

    por_lugar = cliente.get(
        "/api/v1/abonados",
        params={"q": nombre, "id_lugar": ids_junta_a["id_lugar"]},
        headers=headers,
    )
    assert por_lugar.json()["total"] == 1

    conexiones = cliente.get("/api/v1/conexiones", params={"q": nombre}, headers=headers)
    assert conexiones.status_code == 200
    assert conexiones.json()["total"] == 1
    assert conexiones.json()["totales"]["conexiones"] >= 1


# --------------------------------------------------------- edición y baja


def test_conexion_adicional_para_persona_existente(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_persona = datos["persona"]["id_persona"]

    respuesta = cliente.post(
        "/api/v1/conexiones",
        json={"id_persona": id_persona, "id_lugar": ids_junta_a["id_lugar"], "num_personas": 2},
        headers=headers,
    )
    assert respuesta.status_code == 201, respuesta.text
    assert respuesta.json()["pegue"]["titular"]["id_persona"] == id_persona

    ficha = cliente.get(f"/api/v1/abonados/{id_persona}", headers=headers).json()
    assert len(ficha["conexiones"]) == 2


def test_editar_personales_y_identidad_duplicada(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    identidad_a = f"08{_sufijo()}"
    identidad_b = f"08{_sufijo()}"
    a = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], identidad=identidad_a)
    b = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], identidad=identidad_b)
    id_a = a["persona"]["id_persona"]
    id_b = b["persona"]["id_persona"]

    conflicto = cliente.patch(
        f"/api/v1/abonados/{id_b}", json={"identidad": identidad_a}, headers=headers
    )
    assert conflicto.status_code == 409
    assert conflicto.json()["detail"]["id_persona"] == id_a

    ok = cliente.patch(
        f"/api/v1/abonados/{id_b}",
        json={"telefono": "9999-0000", "nombre_completo": f"Renombrado {_sufijo()}"},
        headers=headers,
    )
    assert ok.status_code == 200
    assert ok.json()["persona"]["telefono"] == "9999-0000"
    assert ok.json()["persona"]["identidad"] == identidad_b


def test_modificar_conexion_puede_limpiar_num_personas(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"], num_personas=4)
    id_pegue = datos["conexiones"][0]["id_pegue"]

    respuesta = cliente.patch(
        f"/api/v1/conexiones/{id_pegue}", json={"num_personas": None}, headers=headers
    )
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["pegue"]["num_personas"] is None


def test_desactivar_con_corte_abierto_requiere_confirmacion(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_pegue = datos["conexiones"][0]["id_pegue"]

    cliente.post(
        f"/api/v1/conexiones/{id_pegue}/corte",
        json={"fecha": "2026-03-01", "motivo": "Impago"},
        headers=headers,
    )

    sin_confirmar = cliente.patch(
        f"/api/v1/conexiones/{id_pegue}", json={"estado": "INACTIVO"}, headers=headers
    )
    assert sin_confirmar.status_code == 409
    assert "corte" in sin_confirmar.json()["detail"].lower()

    confirmada = cliente.patch(
        f"/api/v1/conexiones/{id_pegue}",
        json={"estado": "INACTIVO", "confirmar": True},
        headers=headers,
    )
    assert confirmada.status_code == 200
    assert confirmada.json()["pegue"]["estado"] == "INACTIVO"


def test_desactivar_sin_deuda_no_pide_confirmacion(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_pegue = datos["conexiones"][0]["id_pegue"]

    respuesta = cliente.patch(
        f"/api/v1/conexiones/{id_pegue}", json={"estado": "INACTIVO"}, headers=headers
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["pegue"]["estado"] == "INACTIVO"


# ------------------------------------------------- titulares, cortes, reconexión


def test_cambio_titular_conserva_historial_y_valida(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_pegue = datos["conexiones"][0]["id_pegue"]
    id_nuevo = ids_junta_a["id_persona"]  # persona ya registrada en la junta

    misma = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/titular",
        json={"id_persona": id_nuevo, "fecha": "2026-04-01", "motivo": "Prueba"},
        headers=headers,
    )
    # El nuevo titular aún no es el vigente (el vigente es el del alta).
    assert misma.status_code == 200, misma.text

    detalle = cliente.get(f"/api/v1/conexiones/{id_pegue}", headers=headers).json()
    assert len(detalle["titularidades"]) == 2
    vigente = [t for t in detalle["titularidades"] if t["fecha_fin"] is None]
    cerrada = [t for t in detalle["titularidades"] if t["fecha_fin"] is not None]
    assert len(vigente) == 1 and len(cerrada) == 1
    assert vigente[0]["id_persona"] == id_nuevo
    assert cerrada[0]["fecha_fin"] == date(2026, 4, 1).isoformat()
    assert cerrada[0]["motivo"] == "Prueba"

    # Mismo titular vigente → 409.
    repetido = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/titular",
        json={"id_persona": id_nuevo, "fecha": "2026-04-02", "motivo": "Otra vez"},
        headers=headers,
    )
    assert repetido.status_code == 409

    # Fecha anterior al inicio de la vigente → 409.
    atras = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/titular",
        json={
            "id_persona": datos["persona"]["id_persona"],
            "fecha": "2026-03-31",
            "motivo": "Atrás",
        },
        headers=headers,
    )
    assert atras.status_code == 409


def test_corte_y_reconexion_validaciones(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_pegue = datos["conexiones"][0]["id_pegue"]

    # Sin corte abierto no hay reconexión.
    sin_corte = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/reconexion",
        json={"fecha": "2026-05-10"},
        headers=headers,
    )
    assert sin_corte.status_code == 409

    corte = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/corte",
        json={"fecha": "2026-05-01", "motivo": "Impago"},
        headers=headers,
    )
    assert corte.status_code == 200
    assert corte.json()["pegue"]["cortada"] is True
    assert corte.json()["cortes"][0]["fecha_reconexion"] is None

    # Doble corte → 409.
    doble = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/corte",
        json={"fecha": "2026-05-02", "motivo": "Otro"},
        headers=headers,
    )
    assert doble.status_code == 409

    # Reconexión anterior al corte → 409.
    atras = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/reconexion",
        json={"fecha": "2026-04-30"},
        headers=headers,
    )
    assert atras.status_code == 409

    ok = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/reconexion",
        json={"fecha": "2026-05-10"},
        headers=headers,
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["pegue"]["cortada"] is False
    assert ok.json()["cortes"][0]["fecha_reconexion"] == "2026-05-10"

    # Corte sobre una conexión INACTIVA → 409.
    cliente.patch(
        f"/api/v1/conexiones/{id_pegue}",
        json={"estado": "INACTIVO", "confirmar": True},
        headers=headers,
    )
    sobre_inactiva = cliente.post(
        f"/api/v1/conexiones/{id_pegue}/corte",
        json={"fecha": "2026-06-01", "motivo": "X"},
        headers=headers,
    )
    assert sobre_inactiva.status_code == 409


def test_saldo_conexion_igual_al_costo_sin_movimientos(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_pegue = datos["conexiones"][0]["id_pegue"]

    detalle = cliente.get(f"/api/v1/conexiones/{id_pegue}", headers=headers).json()
    assert Decimal(str(detalle["saldo_conexion"])) == Decimal("1500")
    assert detalle["tareas"] == []


# -------------------------------------------------- permisos y aislamiento


def test_fiscalia_solo_lectura(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a, rol="FISCALIA")
    assert cliente.get("/api/v1/abonados", headers=headers).status_code == 200
    assert cliente.get("/api/v1/lugares", headers=headers).status_code == 200

    alta = cliente.post(
        "/api/v1/abonados",
        json={"nombre_completo": f"NoDeber {_sufijo()}", "id_lugar": ids_junta_a["id_lugar"]},
        headers=headers,
    )
    assert alta.status_code == 403

    editar = cliente.patch("/api/v1/abonados/1", json={"telefono": "1"}, headers=headers)
    assert editar.status_code == 403

    corte = cliente.post(
        "/api/v1/conexiones/1/corte",
        json={"fecha": "2026-06-01", "motivo": "X"},
        headers=headers,
    )
    assert corte.status_code == 403

    lugar = cliente.post("/api/v1/lugares", json={"ubicacion": "X"}, headers=headers)
    assert lugar.status_code == 403


def test_aislamiento_junta_b_no_ve_ni_modifica(
    cliente: TestClient,
    engine: Engine,
    ids_junta_a: dict[str, int],
    ids_junta_b: dict[str, int],
) -> None:
    headers_a = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers_a, id_lugar=ids_junta_a["id_lugar"])
    id_persona = datos["persona"]["id_persona"]
    id_pegue = datos["conexiones"][0]["id_pegue"]

    headers_b = _sesion(cliente, engine, ids_junta_b)

    assert cliente.get(f"/api/v1/abonados/{id_persona}", headers=headers_b).status_code == 404
    assert (
        cliente.patch(
            f"/api/v1/abonados/{id_persona}", json={"telefono": "1"}, headers=headers_b
        ).status_code
        == 404
    )
    assert cliente.get(f"/api/v1/conexiones/{id_pegue}", headers=headers_b).status_code == 404
    assert (
        cliente.post(
            f"/api/v1/conexiones/{id_pegue}/corte",
            json={"fecha": "2026-06-01", "motivo": "X"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        cliente.post(
            f"/api/v1/conexiones/{id_pegue}/titular",
            json={"id_persona": ids_junta_b["id_persona"], "fecha": "2026-06-01", "motivo": "X"},
            headers=headers_b,
        ).status_code
        == 404
    )

    # El listado de la junta B jamás incluye a la persona de la junta A.
    listado = cliente.get(
        "/api/v1/abonados", params={"q": datos["persona"]["nombre_completo"]}, headers=headers_b
    )
    assert listado.json()["total"] == 0


def test_busqueda_de_personas_por_nombre_y_clave(
    cliente: TestClient,
    engine: Engine,
    ids_junta_a: dict[str, int],
    ids_junta_b: dict[str, int],
) -> None:
    """GET /api/v1/personas: sirve para elegir titular; solo la junta propia."""
    headers_a = _sesion(cliente, engine, ids_junta_a)
    nombre = f"Titular {_sufijo()}"
    datos = _alta(cliente, headers_a, id_lugar=ids_junta_a["id_lugar"], nombre_completo=nombre)

    por_nombre = cliente.get("/api/v1/personas", params={"q": nombre}, headers=headers_a)
    assert por_nombre.status_code == 200
    cuerpo = por_nombre.json()
    assert cuerpo["total"] == 1
    assert cuerpo["items"][0]["id_persona"] == datos["persona"]["id_persona"]
    assert cuerpo["items"][0]["clave"] == datos["persona"]["clave"]

    por_clave = cliente.get(
        "/api/v1/personas", params={"q": datos["persona"]["clave"]}, headers=headers_a
    )
    assert por_clave.json()["total"] == 1

    # Junta B: la misma búsqueda no encuentra a la persona de la junta A.
    headers_b = _sesion(cliente, engine, ids_junta_b)
    ajena = cliente.get("/api/v1/personas", params={"q": nombre}, headers=headers_b)
    assert ajena.json()["total"] == 0


def test_alta_de_conexion_requiere_lugar(
    cliente: TestClient,
    engine: Engine,
    ids_junta_a: dict[str, int],
) -> None:
    """Integridad: ninguna conexión nace (ni se queda) sin lugar (CU-02)."""
    headers = _sesion(cliente, engine, ids_junta_a)

    sin_lugar = cliente.post(
        "/api/v1/abonados",
        json={"nombre_completo": f"SinLugar {_sufijo()}", "id_lugar": None},
        headers=headers,
    )
    assert sin_lugar.status_code == 400
    assert "lugar" in sin_lugar.json()["detail"].lower()

    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])
    id_persona = datos["persona"]["id_persona"]

    conexion_sin_lugar = cliente.post(
        "/api/v1/conexiones",
        json={"id_persona": id_persona, "id_lugar": None},
        headers=headers,
    )
    assert conexion_sin_lugar.status_code == 400

    id_pegue = datos["conexiones"][0]["id_pegue"]
    parche_borra_lugar = cliente.patch(
        f"/api/v1/conexiones/{id_pegue}",
        json={"id_lugar": None},
        headers=headers,
    )
    assert parche_borra_lugar.status_code == 400

    # El lugar original sigue intacto tras los intentos rechazados.
    ver = cliente.get(f"/api/v1/conexiones/{id_pegue}", headers=headers)
    assert ver.json()["pegue"]["ubicacion"] is not None


def test_lugares_aislados_y_catalogo_estados(
    cliente: TestClient,
    engine: Engine,
    ids_junta_a: dict[str, int],
    ids_junta_b: dict[str, int],
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)

    lugares = cliente.get("/api/v1/lugares", headers=headers).json()
    ubicaciones = [lugar["ubicacion"] for lugar in lugares]
    assert "Sector TEST_A" in ubicaciones
    assert "Sector TEST_B" not in ubicaciones

    creado = cliente.post(
        "/api/v1/lugares",
        json={
            "ubicacion": f"Barrio {_sufijo()}",
            "tipo_lugar": "BARRIO",
            "id_lugar_padre": ids_junta_a["id_lugar"],
        },
        headers=headers,
    )
    assert creado.status_code == 201, creado.text

    padre_ajeno = cliente.post(
        "/api/v1/lugares",
        json={"ubicacion": f"Barrio {_sufijo()}", "id_lugar_padre": ids_junta_b["id_lugar"]},
        headers=headers,
    )
    assert padre_ajeno.status_code == 404

    estados = cliente.get("/api/v1/estados-conexion", headers=headers).json()
    nombres = [e["nombre"] for e in estados]
    assert "ACTIVO" in nombres and "INACTIVO" in nombres


def test_auditoria_registra_alta_de_abonado(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    headers = _sesion(cliente, engine, ids_junta_a)
    datos = _alta(cliente, headers, id_lugar=ids_junta_a["id_lugar"])

    with Session(engine) as db:
        filas = db.scalars(
            select(Auditoria).where(
                Auditoria.junta_id == ids_junta_a["junta_id"],
                Auditoria.tabla == "personas",
                Auditoria.accion == "ALTA_ABONADO",
                Auditoria.id_registro == datos["persona"]["id_persona"],
            )
        ).all()
    assert len(filas) == 1
    assert filas[0].id_usuario is not None
