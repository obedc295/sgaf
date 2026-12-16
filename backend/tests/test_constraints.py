"""Pruebas de integridad y aislamiento estructural multi-junta (D-020).

Cada test corre en una transacción revertida. Los errores esperados usan
savepoints para no abortar la transacción exterior.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import Engine, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Concepto,
    Corte,
    EstadoPegue,
    Ingreso,
    Lugar,
    Mensualidad,
    Pegue,
    Persona,
    Recibo,
    Titularidad,
)


def _pegue(session: Session, ids: dict[str, int], lugar_id: int | None = None) -> Pegue:
    pegue = Pegue(
        junta_id=ids["junta_id"],
        id_lugar=lugar_id if lugar_id is not None else ids["id_lugar"],
        id_estado_pegue=ids["id_estado_pegue"],
        num_personas=3,
        costo_conexion=Decimal("0.00"),
    )
    session.add(pegue)
    session.flush()
    return pegue


# ---------------------------------------------------------------- FKs cruzadas


def test_no_se_puede_referenciar_un_lugar_de_otra_junta(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """El pegue de la junta B no puede apuntar al lugar de la junta A."""
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            pegue = Pegue(
                junta_id=ids_junta_b["junta_id"],
                id_lugar=ids_junta_a["id_lugar"],  # lugar de otra junta
                id_estado_pegue=ids_junta_b["id_estado_pegue"],
                num_personas=1,
                costo_conexion=Decimal("0.00"),
            )
            session.add(pegue)
            session.flush()


def test_no_se_puede_registrar_una_titularidad_cruzada(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """Titularidad de la junta A: pegue propio + persona de la junta B = error."""
    pegue_a = _pegue(session, ids_junta_a)
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Titularidad(
                    junta_id=ids_junta_a["junta_id"],
                    id_pegue=pegue_a.id_pegue,
                    id_persona=ids_junta_b["id_persona"],  # persona ajena
                    fecha_inicio=date(2026, 1, 1),
                )
            )
            session.flush()


def test_no_se_puede_usar_un_usuario_sin_membresia_en_la_junta(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """creado_por debe ser (usuario, junta) de la misma membresía."""
    estado = session.scalar(select(EstadoPegue).where(EstadoPegue.nombre == "ACTIVO"))
    assert estado is not None
    concepto = session.scalar(select(Concepto).where(Concepto.nombre == "Tarifa mensual"))
    assert concepto is not None
    # usuario de la membresía de la junta B aplicado a un ingreso de la junta A
    from app.models import UsuarioJunta

    memb_b = session.scalar(
        select(UsuarioJunta).where(UsuarioJunta.junta_id == ids_junta_b["junta_id"])
    )
    assert memb_b is not None
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Ingreso(
                    junta_id=ids_junta_a["junta_id"],
                    id_concepto=concepto.id_concepto,
                    nombre_pagador="Persona X",
                    monto=Decimal("100.00"),
                    fecha=date(2026, 1, 15),
                    creado_por=memb_b.id_usuario,  # usuario sin membresía en A
                )
            )
            session.flush()


def test_lugar_padre_debe_pertenecer_a_la_misma_junta(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Lugar(
                    junta_id=ids_junta_a["junta_id"],
                    id_lugar_padre=ids_junta_b["id_lugar"],  # jerarquía cruzada
                    ubicacion="Subsector invasido",
                    tipo_lugar="SUBLUGAR",
                )
            )
            session.flush()


# ------------------------------------------------------- unicidad por junta


def test_mensualidad_unica_por_pegue_y_periodo(
    session: Session, ids_junta_a: dict[str, int]
) -> None:
    pegue = _pegue(session, ids_junta_a)
    session.add(
        Mensualidad(
            junta_id=ids_junta_a["junta_id"],
            id_pegue=pegue.id_pegue,
            anio=2026,
            mes=1,
            monto=Decimal("150.00"),
        )
    )
    session.flush()
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Mensualidad(
                    junta_id=ids_junta_a["junta_id"],
                    id_pegue=pegue.id_pegue,
                    anio=2026,
                    mes=1,  # mismo período duplicado
                    monto=Decimal("150.00"),
                )
            )
            session.flush()


def test_mes_fuera_de_rango_es_rechazado(session: Session, ids_junta_a: dict[str, int]) -> None:
    pegue = _pegue(session, ids_junta_a)
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Mensualidad(
                    junta_id=ids_junta_a["junta_id"],
                    id_pegue=pegue.id_pegue,
                    anio=2026,
                    mes=13,  # fuera de 1–12
                    monto=Decimal("150.00"),
                )
            )
            session.flush()


def test_un_solo_titular_vigente_por_pegue(session: Session, ids_junta_a: dict[str, int]) -> None:
    pegue = _pegue(session, ids_junta_a)
    session.add(
        Titularidad(
            junta_id=ids_junta_a["junta_id"],
            id_pegue=pegue.id_pegue,
            id_persona=ids_junta_a["id_persona"],
            fecha_inicio=date(2026, 1, 1),
        )
    )
    session.flush()
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Titularidad(
                    junta_id=ids_junta_a["junta_id"],
                    id_pegue=pegue.id_pegue,
                    id_persona=ids_junta_a["id_persona"],
                    fecha_inicio=date(2026, 2, 1),  # segunda vigente
                )
            )
            session.flush()


def test_un_solo_corte_abierto_por_pegue(session: Session, ids_junta_a: dict[str, int]) -> None:
    pegue = _pegue(session, ids_junta_a)
    session.add(
        Corte(
            junta_id=ids_junta_a["junta_id"],
            id_pegue=pegue.id_pegue,
            fecha_corte=date(2026, 1, 1),
        )
    )
    session.flush()
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Corte(
                    junta_id=ids_junta_a["junta_id"],
                    id_pegue=pegue.id_pegue,
                    fecha_corte=date(2026, 2, 1),  # segundo corte abierto
                )
            )
            session.flush()


def test_numero_de_recibo_unico_por_junta(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    """El mismo número SÍ se puede usar en otra junta; no en la misma."""
    concepto = session.scalar(select(Concepto).where(Concepto.nombre == "Tarifa mensual"))
    assert concepto is not None

    def ingreso_con_recibo(ids: dict[str, int], numero: int) -> None:
        ingreso = Ingreso(
            junta_id=ids["junta_id"],
            id_concepto=concepto.id_concepto,
            nombre_pagador="Pagador",
            monto=Decimal("150.00"),
            fecha=date(2026, 1, 10),
            creado_por=_membresia(session, ids["junta_id"]),
        )
        session.add(ingreso)
        session.flush()
        session.add(
            Recibo(
                junta_id=ids["junta_id"],
                id_ingreso=ingreso.id_ingreso,
                numero=numero,
                fecha_emision=date(2026, 1, 10),
                creado_por=_membresia(session, ids["junta_id"]),
            )
        )
        session.flush()

    ingreso_con_recibo(ids_junta_a, 100)
    ingreso_con_recibo(ids_junta_b, 100)  # otra junta, mismo número: permitido

    with pytest.raises(IntegrityError):
        with session.begin_nested():
            ingreso_con_recibo(ids_junta_a, 100)  # misma junta: rechazado


def test_identidad_unica_dentro_de_la_junta(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    # datos_base ya creó personas con identidad '0801TEST_A'; usamos otra.
    session.add(
        Persona(junta_id=ids_junta_a["junta_id"], nombre_completo="Otra", identidad="0999UNICA")
    )
    session.flush()
    # misma identidad en otra junta: permitida
    session.add(
        Persona(junta_id=ids_junta_b["junta_id"], nombre_completo="Otra B", identidad="0999UNICA")
    )
    session.flush()
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(
                Persona(
                    junta_id=ids_junta_a["junta_id"],
                    nombre_completo="Duplicada",
                    identidad="0999UNICA",  # misma junta: rechazada
                )
            )
            session.flush()


def test_concepto_global_sin_duplicados(session: Session) -> None:
    with pytest.raises(IntegrityError):
        with session.begin_nested():
            session.add(Concepto(nombre="Tarifa mensual", es_ingreso=True, requiere_pegue=True))
            session.flush()


# ------------------------------------------------------- aislamiento consultas


def test_consultas_de_una_junta_no_ven_registros_de_la_otra(
    session: Session, ids_junta_a: dict[str, int], ids_junta_b: dict[str, int]
) -> None:
    _pegue(session, ids_junta_a)
    _pegue(session, ids_junta_b)
    session.flush()

    solo_a = session.scalars(select(Pegue).where(Pegue.junta_id == ids_junta_a["junta_id"])).all()
    solo_b = session.scalars(select(Pegue).where(Pegue.junta_id == ids_junta_b["junta_id"])).all()
    assert len(solo_a) >= 1 and len(solo_b) >= 1
    assert all(p.junta_id == ids_junta_a["junta_id"] for p in solo_a)
    assert all(p.junta_id == ids_junta_b["junta_id"] for p in solo_b)


def test_indice_de_identidad_es_parcial(engine: Engine) -> None:
    """El índice único de identidad solo aplica donde identidad no es nula."""
    with engine.connect() as conn:
        row = conn.execute(
            text("SELECT indexdef FROM pg_indexes WHERE indexname = 'uq_personas_junta_identidad'")
        ).scalar()
    assert row is not None
    assert "identidad IS NOT NULL" in row


def _membresia(session: Session, junta_id: int) -> int:
    from app.models import UsuarioJunta

    memb = session.scalar(select(UsuarioJunta).where(UsuarioJunta.junta_id == junta_id))
    assert memb is not None
    return memb.id_usuario
