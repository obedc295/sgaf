"""Gestión de usuarios, perfil y cambio de contraseña (Fase 14).

Corren contra PostgreSQL real con la API completa (TestClient). Cubren el
alta con contraseña temporal y cambio obligatorio, el restablecimiento con
cierre de sesiones, la edición de rol/membresía con aislamiento por junta y
la persistencia del bloqueo de intentos en BD.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.core.rate_limit import limitador
from app.core.security import hash_password
from app.main import app
from app.models import Rol, Usuario, UsuarioJunta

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
) -> int:
    with Session(engine) as db:
        usuario = Usuario(
            nombre_usuario=nombre,
            password_hash=hash_password(password),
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
        return usuario.id_usuario


def _login(cliente: TestClient, nombre: str, password: str) -> dict:
    respuesta = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": nombre, "password": password}
    )
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()


def _autorizar(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _entrar_admin(cliente: TestClient, nombre: str, password: str, junta_id: int) -> dict:
    datos = _login(cliente, nombre, password)
    r = cliente.post(
        "/api/v1/auth/junta",
        json={"junta_id": junta_id},
        headers=_autorizar(datos["token"]),
    )
    assert r.status_code == 200, r.text
    return datos


# ---------------------------------------------------------------------- tests


def test_crear_usuario_con_password_temporal_y_cambio_obligatorio(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="admin_alta",
        password="clave_admin_1",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    admin = _entrar_admin(cliente, "admin_alta", "clave_admin_1", ids_junta_a["junta_id"])

    alta = cliente.post(
        "/api/v1/usuarios",
        json={"nombre_usuario": "nuevo_operador", "rol": "TESORERIA"},
        headers=_autorizar(admin["token"]),
    )
    assert alta.status_code == 201, alta.text
    temporal = alta.json()["password_temporal"]
    assert temporal
    assert alta.json()["usuario"]["debe_cambiar_password"] is True

    # El listado de la junta muestra a la nueva cuenta con el flag activo.
    lista = cliente.get("/api/v1/usuarios", headers=_autorizar(admin["token"]))
    assert lista.status_code == 200
    fila = next(u for u in lista.json() if u["nombre_usuario"] == "nuevo_operador")
    assert fila["estado"] == "ACTIVA"
    assert fila["debe_cambiar_password"] is True

    # Mientras no cambie la contraseña, solo puede ver su perfil y cambiarla.
    sesion_nueva = _login(cliente, "nuevo_operador", temporal)
    assert sesion_nueva["debe_cambiar_password"] is True
    bloqueado = cliente.get("/api/v1/usuarios", headers=_autorizar(sesion_nueva["token"]))
    assert bloqueado.status_code == 403
    assert "contraseña" in bloqueado.json()["detail"].lower()

    cambio = cliente.post(
        "/api/v1/perfil/password",
        json={
            "password_actual": temporal,
            "password_nueva": "clave_definitiva_1",
            "password_confirmacion": "clave_definitiva_1",
        },
        headers=_autorizar(sesion_nueva["token"]),
    )
    assert cambio.status_code == 200, cambio.text

    # Ya puede usar el sistema y la bandera quedó limpia.
    assert (
        cliente.get("/api/v1/usuarios", headers=_autorizar(sesion_nueva["token"])).status_code
        == 403  # sigue sin permiso: no es ADMIN_JUNTA
    )
    sesion_nueva2 = _login(cliente, "nuevo_operador", "clave_definitiva_1")
    assert sesion_nueva2["debe_cambiar_password"] is False


def test_restablecer_password_genera_temporal_y_cierra_sesiones(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="admin_reset",
        password="clave_admin_2",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    id_victima = _crear_usuario(
        engine,
        nombre="victima",
        password="clave_vieja_1",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    admin = _entrar_admin(cliente, "admin_reset", "clave_admin_2", ids_junta_a["junta_id"])
    victima = _login(cliente, "victima", "clave_vieja_1")
    assert (
        cliente.get("/api/v1/auth/sesion", headers=_autorizar(victima["token"])).status_code == 200
    )

    reset = cliente.post(
        f"/api/v1/usuarios/{id_victima}/password",
        headers=_autorizar(admin["token"]),
    )
    assert reset.status_code == 200, reset.text
    temporal = reset.json()["password_temporal"]
    assert temporal and temporal != "clave_vieja_1"

    # La sesión abierta quedó invalidada de inmediato.
    assert (
        cliente.get("/api/v1/auth/sesion", headers=_autorizar(victima["token"])).status_code == 401
    )
    # Y la contraseña vieja dejó de servir.
    r = cliente.post(
        "/api/v1/auth/login", json={"nombre_usuario": "victima", "password": "clave_vieja_1"}
    )
    assert r.status_code == 401

    reingreso = _login(cliente, "victima", temporal)
    assert reingreso["debe_cambiar_password"] is True


def test_editar_rol_y_membresia_con_aislamiento_por_junta(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    _crear_usuario(
        engine,
        nombre="admin_edita",
        password="clave_admin_3",
        rol="ADMIN_JUNTA",
        junta_id=ids_junta_a["junta_id"],
    )
    id_objetivo = _crear_usuario(
        engine,
        nombre="editame",
        password="clave_edit_1",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    id_ajeno = _crear_usuario(
        engine,
        nombre="de_otra_junta",
        password="clave_ajena_1",
        rol="TESORERIA",
        junta_id=ids_junta_b["junta_id"],
    )
    admin = _entrar_admin(cliente, "admin_edita", "clave_admin_3", ids_junta_a["junta_id"])

    # La víctima trabaja normalmente en la junta A.
    victima = _entrar_admin(cliente, "editame", "clave_edit_1", ids_junta_a["junta_id"])
    sesion_antes = cliente.get("/api/v1/auth/sesion", headers=_autorizar(victima["token"]))
    assert sesion_antes.status_code == 200
    assert sesion_antes.json()["junta"] is not None

    # Un usuario de otra junta no existe "en esta junta" (404, sin filtrar datos).
    ajeno = cliente.patch(
        f"/api/v1/usuarios/{id_ajeno}",
        json={"estado": "INACTIVA"},
        headers=_autorizar(admin["token"]),
    )
    assert ajeno.status_code == 404

    rol = cliente.patch(
        f"/api/v1/usuarios/{id_objetivo}",
        json={"rol": "FISCALIA"},
        headers=_autorizar(admin["token"]),
    )
    assert rol.status_code == 200, rol.text
    assert rol.json()["rol"] == "FISCALIA"

    baja = cliente.patch(
        f"/api/v1/usuarios/{id_objetivo}",
        json={"estado": "INACTIVA"},
        headers=_autorizar(admin["token"]),
    )
    assert baja.status_code == 200
    assert baja.json()["estado"] == "INACTIVA"

    # Pierde la junta activa de inmediato, sin necesidad de cerrar sesión.
    sesion_despues = cliente.get("/api/v1/auth/sesion", headers=_autorizar(victima["token"]))
    assert sesion_despues.status_code == 200
    assert sesion_despues.json()["junta"] is None
    assert cliente.get("/api/v1/usuarios", headers=_autorizar(victima["token"])).status_code == 403

    # Nadie edita su propia membresía desde el panel.
    propio = cliente.patch(
        f"/api/v1/usuarios/{admin['usuario']['id_usuario']}",
        json={"estado": "INACTIVA"},
        headers=_autorizar(admin["token"]),
    )
    assert propio.status_code == 400

    # Solo ADMIN_JUNTA gestiona usuarios.
    _crear_usuario(
        engine,
        nombre="teso_opera",
        password="clave_teso_1",
        rol="TESORERIA",
        junta_id=ids_junta_a["junta_id"],
    )
    teso = _entrar_admin(cliente, "teso_opera", "clave_teso_1", ids_junta_a["junta_id"])
    assert cliente.get("/api/v1/usuarios", headers=_autorizar(teso["token"])).status_code == 403


def test_bloqueo_de_intentos_persiste_en_bd(
    cliente: TestClient, engine: Engine, ids_junta_a: dict[str, int]
) -> None:
    """El bloqueo sobrevive al límite en memoria (5 fallos → 15 min en BD)."""
    _crear_usuario(
        engine,
        nombre="bloqueado",
        password="clave_correcta_1",
        rol="LECTURA",
        junta_id=ids_junta_a["junta_id"],
    )
    for i in range(5):
        r = cliente.post(
            "/api/v1/auth/login",
            json={"nombre_usuario": "bloqueado", "password": f"mala_{i}"},
        )
        assert r.status_code == 401

    # Se vacía el limitador en memoria: si el bloqueo no estuviera en BD,
    # el siguiente intento con la contraseña correcta funcionaría.
    limitador.reiniciar_todo()
    r = cliente.post(
        "/api/v1/auth/login",
        json={"nombre_usuario": "bloqueado", "password": "clave_correcta_1"},
    )
    assert r.status_code == 429
