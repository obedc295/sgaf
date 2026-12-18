"""Pruebas de autenticación, permisos, revocación y aislamiento (Fase 04).

Corren contra PostgreSQL real con la API completa (TestClient). Los usuarios
se crean por prueba con nombres únicos; el limitador de intentos se limpia
entre pruebas.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.deps import SesionActual, verificar_permiso
from app.core.rate_limit import limitador
from app.core.security import hash_password, hash_token
from app.main import app
from app.models import Auditoria, Rol, Sesion, Usuario, UsuarioJunta

# ------------------------------------------------------------------ fixtures


@pytest.fixture(autouse=True)
def _limpiar_limitador() -> Iterator[None]:
    limitador.reiniciar_todo()
    yield
    limitador.reiniciar_todo()


@pytest.fixture
def cliente(datos_base: dict[str, dict[str, int]]) -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


def _crear_usuario(
    engine: Engine,
    *,
    nombre: str,
    password: str,
    rol: str,
    junta_id: int,
    activo: bool = True,
    membresia_activa: bool = True,
) -> int:
    with Session(engine) as db:
        usuario = Usuario(
            nombre_usuario=nombre,
            password_hash=hash_password(password),
            activo=activo,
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
                estado="ACTIVA" if membresia_activa else "INACTIVA",
                fecha_incorporacion=date(2026, 1, 1),
            )
        )
        db.commit()
        return usuario.id_usuario


def _login(cliente: TestClient, nombre: str, password: str) -> dict:
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": nombre, "password": password}
    )
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()


def _autorizar(cliente: TestClient, token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --------------------------------------------------------------------- login


def test_login_correcto_devuelve_token_y_membresias(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="alice",
        password="secreta_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "alice", "secreta_123")
    assert datos["token"]
    assert datos["usuario"]["nombre_usuario"] == "alice"
    assert datos["expira_en"]
    juntas = [m["junta_id"] for m in datos["membresias"]]
    assert ids_junta_a["junta_id"] in juntas
    assert any(m["rol"] == "TESORERIA" for m in datos["membresias"])


def test_login_con_password_incorrecta_da_error_generico(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="bob",
        password="correcta_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": "bob", "password": "otra_clave"}
    )
    assert respuesta.status_code == 401
    assert respuesta.json()["detail"] == "Usuario o contraseña incorrectos"


def test_login_usuario_inexistente_mismo_mensaje(
    cliente: TestClient,
) -> None:
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": "no_existe", "password": "x"}
    )
    assert respuesta.status_code == 401
    assert respuesta.json()["detail"] == "Usuario o contraseña incorrectos"


def test_login_usuario_inactivo_mismo_mensaje(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="carla",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
        activo=False,
    )
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": "carla", "password": "clave_123"}
    )
    assert respuesta.status_code == 401
    # Mismo texto que usuario inexistente: no revela si el usuario existe.
    assert respuesta.json()["detail"] == "Usuario o contraseña incorrectos"


def test_login_sin_password_es_rechazado(cliente: TestClient) -> None:
    respuesta = cliente.post("/api/v1/auth/login", json={"nombre_usuario": "alice"})
    assert respuesta.status_code == 422


def test_login_sin_membresias_devuelve_lista_vacia(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    with Session(engine) as db:
        usuario = Usuario(nombre_usuario="sin_membresia", password_hash=hash_password("c1"))
        db.add(usuario)
        db.commit()
    datos = _login(cliente, "sin_membresia", "c1")
    assert datos["membresias"] == []


# ---------------------------------------------------------- sesión requerida


def test_sesion_requerida_sin_token(cliente: TestClient) -> None:
    respuesta = cliente.get("/api/v1/auth/sesion")
    assert respuesta.status_code == 401


def test_token_invalido_o_basura_es_rechazado(cliente: TestClient) -> None:
    respuesta = cliente.get("/api/v1/auth/sesion", headers=_autorizar(cliente, "token_inventado"))
    assert respuesta.status_code == 401


def test_login_publico_y_salud_publicos(cliente: TestClient) -> None:
    assert cliente.get("/api/v1/salud").status_code == 200


# ------------------------------------------------- junta activa (server-side)


def test_elegir_junta_propia_activa_contexto(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="diana",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "diana", "clave_123")
    respuesta = cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["rol"] == "TESORERIA"
    assert "registrar_cobros" in cuerpo["permisos"]

    sesion = cliente.get("/api/v1/auth/sesion", headers=_autorizar(cliente, datos["token"])).json()
    assert sesion["junta"]["junta_id"] == ids_junta_a["junta_id"]


def test_no_se_puede_elegir_junta_de_otro_usuario(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """IDOR/BOLA: intentar activar una junta sin membresía → 403."""
    _crear_usuario(
        engine,
        nombre="eve",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "eve", "clave_123")
    respuesta = cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_b["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    assert respuesta.status_code == 403


def test_membresia_inactiva_no_puede_activar_junta(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="fabi",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
        membresia_activa=False,
    )
    datos = _login(cliente, "fabi", "clave_123")
    assert datos["membresias"] == []
    respuesta = cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    assert respuesta.status_code == 403


def test_junta_inactiva_no_se_puede_activar(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    from app.models import Junta

    _crear_usuario(
        engine,
        nombre="gabo",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )

    try:
        with Session(engine) as db:
            junta = db.get(Junta, ids_junta_a["junta_id"])
            assert junta is not None
            junta.estado = "INACTIVA"
            db.commit()
        datos = _login(cliente, "gabo", "clave_123")
        respuesta = cliente.post(
            "/api/v1/auth/junta",
            json={"junta_id": ids_junta_a["junta_id"]},
            headers=_autorizar(cliente, datos["token"]),
        )
        assert respuesta.status_code == 403
    finally:
        # restaurar para otras pruebas
        with Session(engine) as db:
            junta = db.get(Junta, ids_junta_a["junta_id"])
            assert junta is not None
            junta.estado = "ACTIVA"
            db.commit()


def test_header_junta_falso_es_ignorado(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """El cliente no dicta la junta: un header spoofed no cambia el contexto."""
    _crear_usuario(
        engine,
        nombre="hugo",
        password="clave_123",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "hugo", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    respuesta = cliente.get(
        "/api/v1/auth/sesion",
        headers={
            **_autorizar(cliente, datos["token"]),
            "X-Junta-Id": str(ids_junta_b["junta_id"]),
        },
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["junta"]["junta_id"] == ids_junta_a["junta_id"]


# ------------------------------------------------------------------ permisos


def _sesion_fake(permisos: set[str], junta_id: int | None = 1) -> SesionActual:
    return SesionActual(
        id_sesion=1,
        id_usuario=1,
        nombre_usuario="u",
        junta_id=junta_id,
        id_rol=1 if junta_id else None,
        rol_nombre="R" if junta_id else None,
        permisos=frozenset(permisos),
        expira_en=datetime.now(UTC) + timedelta(hours=1),
    )


def test_verificar_permiso_deniega_sin_junta() -> None:
    with pytest.raises(HTTPException) as exc:
        verificar_permiso(_sesion_fake({"registrar_cobros"}, junta_id=None), "registrar_cobros")
    assert exc.value.status_code == 403


def test_verificar_permiso_deniega_codigo_faltante() -> None:
    # Fiscalía consulta pero no modifica cobros (ROLES_AND_PERMISSIONS.md).
    fiscalia = _sesion_fake({"ver_informes", "ver_estado_cuenta"})
    with pytest.raises(HTTPException) as exc:
        verificar_permiso(fiscalia, "registrar_cobros")
    assert exc.value.status_code == 403
    verificar_permiso(fiscalia, "ver_informes")  # consulta: no lanza


def test_miembros_requiere_gestionar_usuarios(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """TESORERIA y FISCALIA no gestionan usuarios; ADMIN_JUNTA sí."""
    for nombre, rol in (("op_teso", "TESORERIA"), ("op_fisca", "FISCALIA")):
        _crear_usuario(
            engine,
            nombre=nombre,
            password="clave_123",
            rol=rol,
            junta_id=ids_junta_a["junta_id"],
        )
        datos = _login(cliente, nombre, "clave_123")
        cliente.post(
            "/api/v1/auth/junta",
            json={"junta_id": ids_junta_a["junta_id"]},
            headers=_autorizar(cliente, datos["token"]),
        )
        respuesta = cliente.get("/api/v1/miembros", headers=_autorizar(cliente, datos["token"]))
        assert respuesta.status_code == 403, f"{rol} no debería listar miembros"

    _crear_usuario(
        engine,
        nombre="op_admin",
        password="clave_123",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "op_admin", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    respuesta = cliente.get("/api/v1/miembros", headers=_autorizar(cliente, datos["token"]))
    assert respuesta.status_code == 200
    nombres = [m["nombre_usuario"] for m in respuesta.json()]
    assert "op_admin" in nombres


def test_miembros_no_cruza_juntas(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """BOLA: viendo la junta A jamás aparecen miembros de la junta B."""
    _crear_usuario(
        engine,
        nombre="admin_a",
        password="clave_123",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    _crear_usuario(
        engine,
        nombre="admin_b",
        password="clave_123",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_b["junta_id"],
    )
    datos = _login(cliente, "admin_a", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    respuesta = cliente.get("/api/v1/miembros", headers=_autorizar(cliente, datos["token"]))
    nombres = [m["nombre_usuario"] for m in respuesta.json()]
    assert "admin_a" in nombres
    assert "admin_b" not in nombres
    # Intento directo de cruzar con el header del navegador:
    respuesta_b = cliente.get(
        "/api/v1/miembros",
        headers={
            **_autorizar(cliente, datos["token"]),
            "X-Junta-Id": str(ids_junta_b["junta_id"]),
        },
    )
    nombres_b = [m["nombre_usuario"] for m in respuesta_b.json()]
    assert "admin_b" not in nombres_b


# ------------------------------------------------------- revocación / expiración


def test_logout_revoca_el_token(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="ivan",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "ivan", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    logout = cliente.post("/api/v1/auth/logout", headers=_autorizar(cliente, datos["token"]))
    assert logout.status_code == 200
    despues = cliente.get("/api/v1/auth/sesion", headers=_autorizar(cliente, datos["token"]))
    assert despues.status_code == 401


def test_sesion_expirada_es_rechazada(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="juli",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "juli", "clave_123")
    with Session(engine) as db:
        fila = db.scalar(select(Sesion).where(Sesion.token_hash == hash_token(datos["token"])))
        assert fila is not None
        fila.expira_en = datetime.now(UTC) - timedelta(minutes=1)
        db.commit()
    respuesta = cliente.get("/api/v1/auth/sesion", headers=_autorizar(cliente, datos["token"]))
    assert respuesta.status_code == 401


def test_usuario_desactivado_pierde_acceso(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="karen",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "karen", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    with Session(engine) as db:
        usuario = db.scalar(select(Usuario).where(Usuario.nombre_usuario == "karen"))
        assert usuario is not None
        usuario.activo = False
        db.commit()
    respuesta = cliente.get("/api/v1/auth/sesion", headers=_autorizar(cliente, datos["token"]))
    assert respuesta.status_code == 401


def test_membresia_revocada_deja_contexto_sin_junta(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    id_usuario = _crear_usuario(
        engine,
        nombre="leo",
        password="clave_123",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "leo", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    with Session(engine) as db:
        memb = db.scalar(
            select(UsuarioJunta).where(
                UsuarioJunta.junta_id == ids_junta_a["junta_id"],
                UsuarioJunta.id_usuario == id_usuario,
            )
        )
        assert memb is not None
        memb.estado = "INACTIVA"
        db.commit()

    sesion = cliente.get("/api/v1/auth/sesion", headers=_autorizar(cliente, datos["token"]))
    assert sesion.status_code == 200
    assert sesion.json()["junta"] is None
    # Sin junta activa no puede usar rutas que exigen permisos:
    miembros = cliente.get("/api/v1/miembros", headers=_autorizar(cliente, datos["token"]))
    assert miembros.status_code == 403


# ----------------------------------------------------------- fuerza bruta


def test_fuerza_brutal_bloquea_incluso_con_password_correcta(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="mario",
        password="clave_correcta",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    for i in range(5):
        r = cliente.post(
            "/api/v1/auth/login",
            json={"nombre_usuario": "mario", "password": f"mala_{i}"},
        )
        assert r.status_code == 401
    bloqueo = cliente.post(
        "/api/v1/auth/login",
        json={"nombre_usuario": "mario", "password": "clave_correcta"},
    )
    assert bloqueo.status_code == 429


def test_login_exitoso_reinicia_el_contador(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="nora",
        password="clave_buena",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    for i in range(4):
        cliente.post("/api/v1/auth/login", json={"nombre_usuario": "nora", "password": f"mala_{i}"})
    assert _login(cliente, "nora", "clave_buena")["token"]
    # Si el contador no se hubiera reiniciado, 4 fallos más lo bloquearían.
    for i in range(4):
        r = cliente.post(
            "/api/v1/auth/login", json={"nombre_usuario": "nora", "password": f"otra_{i}"}
        )
        assert r.status_code == 401, "no debería estar bloqueada aún"


# --------------------------------------------------------------- auditoría


def test_auditoria_registra_activacion_y_cierre(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="omar",
        password="clave_123",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    datos = _login(cliente, "omar", "clave_123")
    cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": ids_junta_a["junta_id"]},
        headers=_autorizar(cliente, datos["token"]),
    )
    cliente.post("/api/v1/auth/logout", headers=_autorizar(cliente, datos["token"]))

    with Session(engine) as db:
        filas = db.scalars(
            select(Auditoria)
            .where(
                Auditoria.junta_id == ids_junta_a["junta_id"],
                Auditoria.tabla == "sesiones",
            )
            .order_by(Auditoria.id_auditoria)
        ).all()
        acciones = [f.accion for f in filas]
        assert "JUNTA_ACTIVADA" in acciones
        assert "SESION_CERRADA" in acciones
        for fila in filas:
            assert fila.id_usuario is not None
            assert fila.id_registro > 0
