"""Generación y consulta de mensualidades (CU-03 flujo básico y 2a).

La mensualidad congela el monto de la tarifa vigente al crearse: cambiar
la tarifa después no modifica cargos históricos (regla de negocio). La
unicidad `(junta_id, id_pegue, anio, mes)` impide duplicar el cargo del
mismo período.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from fastapi import HTTPException, status
from sqlalchemy import String, cast, func, literal, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.audit import registrar_auditoria
from app.models import Mensualidad, Pegue, RegularizacionHistorica
from app.schemas.cobros import (
    GeneracionPreviewSalida,
    GeneracionSalida,
    MensualidadPendiente,
    PeriodoMonto,
)
from app.services.cobros import comunes, tarifas
from app.services.padron import comunes as padron

if TYPE_CHECKING:
    from app.models import Tarifa


def monto_de(tarifa: Tarifa, num_personas: int) -> Decimal:
    return tarifas.monto_mensualidad(tarifa, num_personas)


def pendientes(
    db: Session, junta_id: int, id_pegue: int, *, bloquear: bool = False
) -> list[Mensualidad]:
    """Mensualidades sin pago ni regularización histórica, de la más antigua a la reciente."""
    periodo_m = func.concat(
        func.lpad(cast(Mensualidad.anio, String), 4, "0"),
        "-",
        func.lpad(cast(Mensualidad.mes, String), 2, "0"),
    )
    regularizada = (
        select(literal(1))
        .where(
            RegularizacionHistorica.junta_id == junta_id,
            RegularizacionHistorica.id_pegue == Mensualidad.id_pegue,
            RegularizacionHistorica.estado == "ACTIVA",
            RegularizacionHistorica.periodo_desde <= periodo_m,
            RegularizacionHistorica.periodo_hasta >= periodo_m,
        )
        .exists()
    )
    consulta = (
        select(Mensualidad)
        .where(
            Mensualidad.junta_id == junta_id,
            Mensualidad.id_pegue == id_pegue,
            Mensualidad.id_ingreso.is_(None),
            ~regularizada,
        )
        .order_by(Mensualidad.anio, Mensualidad.mes)
    )
    if bloquear:
        # Bloqueo de fila para que dos cobros simultáneos no cuelen el mismo mes.
        consulta = consulta.with_for_update()
    return list(db.execute(consulta).scalars().all())


def a_salida(m: Mensualidad) -> MensualidadPendiente:
    return MensualidadPendiente(
        id_mensualidad=m.id_mensualidad, anio=m.anio, mes=m.mes, monto=m.monto
    )


def a_periodo(m: Mensualidad) -> PeriodoMonto:
    return PeriodoMonto(anio=m.anio, mes=m.mes, monto=m.monto)


def ultimo_mes_pagado(db: Session, junta_id: int, id_pegue: int) -> tuple[int, int] | None:
    """Último período con la mensualidad ligada a un ingreso vigente.

    La anulación de un ingreso libera `id_ingreso`, por lo que un pago
    anulado deja de contar como pagado.
    """
    fila = db.execute(
        select(Mensualidad.anio, Mensualidad.mes)
        .where(
            Mensualidad.junta_id == junta_id,
            Mensualidad.id_pegue == id_pegue,
            Mensualidad.id_ingreso.is_not(None),
        )
        .order_by(Mensualidad.anio.desc(), Mensualidad.mes.desc())
        .limit(1)
    ).first()
    return (fila.anio, fila.mes) if fila is not None else None


def _candidatas(db: Session, junta_id: int, anio: int, mes: int) -> list[Pegue]:
    """Conexiones activas sin mensualidad en el período (CU-03 2a)."""
    subq = select(Mensualidad.id_pegue).where(
        Mensualidad.junta_id == junta_id,
        Mensualidad.anio == anio,
        Mensualidad.mes == mes,
    )
    return list(
        db.execute(
            select(Pegue)
            .where(
                Pegue.junta_id == junta_id,
                Pegue.id_estado_pegue == padron.id_estado(db, padron.ESTADO_ACTIVO),
                ~Pegue.id_pegue.in_(subq),
            )
            .order_by(Pegue.id_pegue)
        )
        .scalars()
        .all()
    )


def _existentes(db: Session, junta_id: int, anio: int, mes: int) -> int:
    return (
        db.scalar(
            select(func.count(Mensualidad.id_mensualidad)).where(
                Mensualidad.junta_id == junta_id,
                Mensualidad.anio == anio,
                Mensualidad.mes == mes,
            )
        )
        or 0
    )


def fecha_alta(pegue: Pegue) -> date:
    """Fecha desde la que se pueden generar mensualidades de la conexión.

    Usa `fecha_instalacion` si está registrada (permite facturar desde la
    instalación real, por ejemplo en importaciones del padrón); si no, la
    fecha de alta del registro (`creado_en`). La mensualidad del mes de alta
    sí se permite: solo se excluyen períodos anteriores.
    """
    return pegue.fecha_instalacion or pegue.creado_en.date()


def _plan(
    db: Session, junta_id: int, anio: int, mes: int, dia: int
) -> tuple[list[tuple[Pegue, Decimal]], int, int, int]:
    """Devuelve (plan con monto, existentes, sin_personas, anteriores_al_alta).

    No se generan mensualidades de períodos anteriores a la fecha de la
    conexión (`fecha_alta`); las excluidas se cuentan para avisar en el
    preview y en el resultado.
    """
    candidatas = _candidatas(db, junta_id, anio, mes)
    validas: list[Pegue] = []
    anteriores_al_alta = 0
    for pegue in candidatas:
        alta = fecha_alta(pegue)
        if (anio, mes) >= (alta.year, alta.month):
            validas.append(pegue)
        else:
            anteriores_al_alta += 1
    if not validas:
        return [], _existentes(db, junta_id, anio, mes), 0, anteriores_al_alta

    tarifa = tarifas.tarifa_vigente(db, junta_id, date(anio, mes, dia))
    plan: list[tuple[Pegue, Decimal]] = []
    cobra_por_persona = tarifa.valor_x_persona > 0
    sin_personas = 0
    for pegue in validas:
        if pegue.num_personas is None:
            sin_personas += 1
            if cobra_por_persona:
                continue
        num_personas = pegue.num_personas or 0
        plan.append((pegue, monto_de(tarifa, num_personas)))
    return plan, _existentes(db, junta_id, anio, mes), sin_personas, anteriores_al_alta


def preview_generar(
    db: Session, junta_id: int, anio: int, mes: int, dia: int
) -> GeneracionPreviewSalida:
    comunes.validar_periodo(anio, mes, dia)
    comunes.mes_abierto(db, junta_id, date(anio, mes, 1))
    plan, existentes, sin_personas, anteriores_al_alta = _plan(db, junta_id, anio, mes, dia)
    montos = [m for _, m in plan]
    return GeneracionPreviewSalida(
        anio=anio,
        mes=mes,
        a_crear=len(plan),
        ya_existentes=existentes,
        sin_personas=sin_personas,
        anteriores_al_alta=anteriores_al_alta,
        total=sum(montos, Decimal("0")),
        monto_minimo=min(montos) if montos else None,
        monto_maximo=max(montos) if montos else None,
    )


def generar(
    db: Session, junta_id: int, id_usuario: int, anio: int, mes: int, dia: int
) -> GeneracionSalida:
    """Crea las mensualidades pendientes del período en una transacción."""
    comunes.validar_periodo(anio, mes, dia)
    comunes.mes_abierto(db, junta_id, date(anio, mes, 1))
    plan, existentes, sin_personas, anteriores_al_alta = _plan(db, junta_id, anio, mes, dia)

    creadas = 0
    total = Decimal("0")
    for pegue, monto in plan:
        db.add(
            Mensualidad(
                junta_id=junta_id,
                id_pegue=pegue.id_pegue,
                anio=anio,
                mes=mes,
                monto=monto,
            )
        )
        total += monto
        creadas += 1

    if creadas:
        try:
            db.flush()
        except IntegrityError:
            # Otra generación del mismo período corrió a la vez: la unicidad
            # (junta, pegue, año, mes) impide el duplicado.
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Otra generación de este período está en curso. Intente de nuevo.",
            ) from None
        registrar_auditoria(
            db,
            junta_id=junta_id,
            tabla="mensualidades",
            id_registro=0,
            accion="GENERAR_MENSUALIDADES",
            id_usuario=id_usuario,
            datos={"anio": anio, "mes": mes, "creadas": creadas, "total": str(total)},
        )
    db.commit()

    return GeneracionSalida(
        anio=anio,
        mes=mes,
        creadas=creadas,
        ya_existentes=existentes,
        sin_personas=sin_personas,
        anteriores_al_alta=anteriores_al_alta,
        total=total,
    )


def plan_adelantados(
    db: Session,
    junta_id: int,
    id_pegue: int,
    *,
    desde: tuple[int, int],
    cantidad: int,
    tarifa: Tarifa,
    num_personas: int | None,
) -> list[PeriodoMonto]:
    """Meses por adelantado a crear, en orden, saltando los ya existentes.

    `desde` es el último período ya cobrado o pendiente; los adelantados
    empiezan en el siguiente mes. `num_personas` solo es obligatorio cuando
    la tarifa cobra por persona; con cargo fijo basta la base.
    """
    if cantidad <= 0:
        return []
    if tarifa.valor_x_persona > 0 and num_personas is None:
        raise HTTPException(
            status_code=400,
            detail=(
                "La conexión no tiene número de personas registrado y la tarifa "
                "vigente cobra por persona; no se pueden calcular meses por adelantado."
            ),
        )
    existentes = {
        (m.anio, m.mes)
        for m in db.execute(
            select(Mensualidad.anio, Mensualidad.mes).where(
                Mensualidad.junta_id == junta_id, Mensualidad.id_pegue == id_pegue
            )
        ).all()
    }
    monto = monto_de(tarifa, num_personas or 0)
    anio, mes = desde
    plan: list[PeriodoMonto] = []
    while len(plan) < cantidad:
        mes += 1
        if mes == 13:
            anio, mes = anio + 1, 1
        if (anio, mes) in existentes:
            continue
        plan.append(PeriodoMonto(anio=anio, mes=mes, monto=monto))
    return plan
