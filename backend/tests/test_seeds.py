"""Pruebas de las semillas de desarrollo: contenido e idempotencia."""

from __future__ import annotations

from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from app.models import (
    Concepto,
    EstadoPegue,
    Junta,
    Permiso,
    Rol,
    RolPermiso,
    TipoComprobante,
    TipoDocumento,
)


def test_seeds_contienen_los_catalogos_del_informe(session: Session) -> None:
    # Informe 6.6.1 + ROLES_AND_PERMISSIONS
    roles = set(session.scalars(select(Rol.nombre)).all())
    assert {"ADMIN_JUNTA", "TESORERIA", "FISCALIA", "PRESIDENCIA", "SECRETARIA", "LECTURA"} <= roles

    permisos = set(session.scalars(select(Permiso.codigo)).all())
    assert {"registrar_cobros", "gestionar_egresos", "gestionar_usuarios"} <= permisos

    estados = set(session.scalars(select(EstadoPegue.nombre)).all())
    assert estados == {"ACTIVO", "INACTIVO"}

    tipos_c = set(session.scalars(select(TipoComprobante.nombre)).all())
    assert tipos_c == {"FACTURA", "RECIBO_INTERNO", "OTRO_COMPROBANTE"}

    conceptos = set(session.scalars(select(Concepto.nombre)).all())
    assert "Tarifa mensual" in conceptos and "Materiales" in conceptos
    assert len(conceptos) == 8

    tipos_d = set(session.scalars(select(TipoDocumento.nombre)).all())
    assert len(tipos_d) == 6


def test_tesoreria_tiene_permisos_operativos_y_fiscalia_solo_consulta(
    session: Session,
) -> None:
    def codigos_rol(nombre: str) -> set[str]:
        fila = session.execute(
            select(Permiso.codigo)
            .join(RolPermiso, RolPermiso.id_permiso == Permiso.id_permiso)
            .join(Rol, Rol.id_rol == RolPermiso.id_rol)
            .where(Rol.nombre == nombre)
        ).all()
        return {f[0] for f in fila}

    tesoreria = codigos_rol("TESORERIA")
    fiscalia = codigos_rol("FISCALIA")
    assert "registrar_cobros" in tesoreria
    assert "gestionar_egresos" in tesoreria
    assert "registrar_cobros" not in fiscalia  # fiscalía no modifica cobros
    assert "gestionar_egresos" not in fiscalia
    assert "ver_informes" in fiscalia


def test_seeds_unico_parametro_de_mora(session: Session) -> None:
    """D-049: la junta demo nace con el umbral provisional del informe (2).

    La clave es única **por junta** (una junta, un umbral); otras juntas
    pueden tener la suya propia.
    """
    from app.models import Configuracion, Junta

    junta = session.scalar(select(Junta).where(Junta.codigo == "GUADALAJARA"))
    assert junta is not None
    demo = session.scalars(
        select(Configuracion).where(
            Configuracion.clave == "mora_meses_vencidos",
            Configuracion.junta_id == junta.id_junta,
        )
    ).all()
    assert len(demo) == 1
    assert demo[0].valor == "2"

    parejas = [(fila.junta_id, fila.clave) for fila in session.scalars(select(Configuracion)).all()]
    assert len(parejas) == len(set(parejas)), "una junta no puede repetir la misma clave"


def test_junta_demo_identificada_por_codigo(session: Session) -> None:
    junta = session.scalar(select(Junta).where(Junta.codigo == "GUADALAJARA"))
    assert junta is not None
    assert "Guadalajara" in junta.nombre


def test_seeds_idempotentes(engine: Engine) -> None:
    """Ejecutar sembrar() dos veces no duplica filas (sin importar el orden)."""
    from scripts.seed_dev import sembrar

    with Session(engine) as s1:
        sembrar(s1)  # primera pasada (puede insertar o no)
        tras_primera = _conteos(s1)
        sembrar(s1)  # segunda pasada: no debe cambiar nada
        tras_segunda = _conteos(s1)
    assert tras_primera == tras_segunda


def _conteos(session: Session) -> dict[str, int]:
    from app.models import Correlativo

    return {
        "roles": session.scalar(select(func.count()).select_from(Rol)) or 0,
        "permisos": session.scalar(select(func.count()).select_from(Permiso)) or 0,
        "roles_permisos": session.scalar(select(func.count()).select_from(RolPermiso)) or 0,
        "conceptos": session.scalar(select(func.count()).select_from(Concepto)) or 0,
        "juntas": session.scalar(select(func.count()).select_from(Junta)) or 0,
        "correlativos": session.scalar(select(func.count()).select_from(Correlativo)) or 0,
    }
