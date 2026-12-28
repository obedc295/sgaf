"""Mora y estado de cuenta (CU-04, RF-05, RF-13).

Todo se calcula en el momento de la consulta: no existe un saldo o una mora
almacenados que un usuario pueda editar (regla de negocio; RF-05, RF-11 y
RF-13 piden calcularlos en vistas). La mora usa el parámetro
`mora_meses_vencidos` de `configuracion` por junta (D-049); sin fila, rige el
valor provisional del informe (2 meses).

Estados de una conexión, en este orden:
- `CORTADA` si tiene un corte sin reconectar (gana sobre el resto);
- `MOROSO` si los meses vencidos alcanzan el umbral configurado;
- `AL_DIA` en cualquier otro caso.

Las exenciones de mora no están definidas en el informe ni aprobadas: no se
aplica ninguna (D-051; TODO explícito para cuando se definan).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import String, and_, case, cast, func, literal, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import Subquery

from app.models import (
    Configuracion,
    Corte,
    Ingreso,
    Mensualidad,
    Pegue,
    Persona,
    Recibo,
    RegularizacionHistorica,
    TareaConexion,
    Titularidad,
)
from app.schemas.cobros import MesAnio
from app.schemas.mora import (
    CorteEstadoCuenta,
    EstadoCuentaSalida,
    MesEstadoCuenta,
    MorosoFila,
    MorosoListadoSalida,
    ResumenAbonados,
    ResumenEstadoCuenta,
    TareaEstadoCuenta,
    TitularEstadoCuenta,
)
from app.services.cobros import comunes, mensualidades
from app.services.padron import comunes as padron

CLAVE_UMBRAL = "mora_meses_vencidos"
UMBRAL_DEFECTO = 2  # valor provisional del informe CU-04 paso 2 (D-049)

ESTADO_AL_DIA = "AL_DIA"
ESTADO_MOROSO = "MOROSO"
ESTADO_CORTADA = "CORTADA"
ESTADOS_LISTADO = (ESTADO_AL_DIA, ESTADO_MOROSO, ESTADO_CORTADA)


def umbral_mora(db: Session, junta_id: int) -> int:
    """Meses vencidos que vuelven moroso a un abonado (configurable, D-049)."""
    fila = db.get(Configuracion, {"junta_id": junta_id, "clave": CLAVE_UMBRAL})
    if fila is None:
        return UMBRAL_DEFECTO
    try:
        valor = int(fila.valor)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=(
                f"La configuración «{CLAVE_UMBRAL}» debe ser un número entero "
                f"(valor actual: «{fila.valor}»). Corrija la configuración de la junta."
            ),
        ) from None
    if valor < 1:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=(
                f"La configuración «{CLAVE_UMBRAL}» debe ser al menos 1 "
                f"(valor actual: {valor}). Corrija la configuración de la junta."
            ),
        )
    return valor


def situacion(meses_vencidos: int, cortada: bool, umbral: int) -> str:
    """Estado del abonado según CU-04 paso 3 (corte > mora > al día)."""
    if cortada:
        return ESTADO_CORTADA
    if meses_vencidos >= umbral:
        return ESTADO_MOROSO
    return ESTADO_AL_DIA


def _consulta_deuda(junta_id: int, hoy: date) -> Subquery:
    """Subconsulta agregada por conexión (CU-04 paso 3):

    - `meses`: mensualidades pendientes **anteriores al mes en curso**;
    - `monto`: suma de **todas** las mensualidades pendientes (incluye la del
      mes en curso, que todavía no vence).
    """
    vencida = or_(
        Mensualidad.anio < hoy.year,
        and_(Mensualidad.anio == hoy.year, Mensualidad.mes < hoy.month),
    )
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
    return (
        select(
            Mensualidad.id_pegue.label("id_pegue"),
            func.coalesce(func.sum(case((vencida, 1), else_=0)), 0).label("meses"),
            func.coalesce(func.sum(Mensualidad.monto), 0).label("monto"),
        )
        .where(
            Mensualidad.junta_id == junta_id,
            Mensualidad.id_ingreso.is_(None),
            ~regularizada,
        )
        .group_by(Mensualidad.id_pegue)
        .subquery()
    )


# ---------------------------------------------------------- listado de mora


def listado_morosos(
    db: Session,
    junta_id: int,
    *,
    estado: str | None,
    id_lugar: int | None,
    min_meses_vencidos: int | None,
    pagina: int,
    por_pagina: int,
) -> MorosoListadoSalida:
    """CU-04 pasos 3–5: conexiones activas con su deuda, estado y filtros."""
    if estado is not None and estado not in ESTADOS_LISTADO:
        raise HTTPException(status_code=400, detail="Estado inválido para el filtro.")

    hoy = date.today()
    umbral = umbral_mora(db, junta_id)
    deuda = _consulta_deuda(junta_id, hoy)
    meses = func.coalesce(deuda.c.meses, 0)
    monto = func.coalesce(deuda.c.monto, 0)
    cortada = padron.existe_corte_abierto(junta_id, Pegue.id_pegue)

    conds: list = [
        Pegue.junta_id == junta_id,
        Pegue.id_estado_pegue == padron.id_estado(db, padron.ESTADO_ACTIVO),
        # Solo conexiones con mensualidades pendientes: sin deuda el listado
        # de mora no aporta (D-052).
        deuda.c.id_pegue.is_not(None),
    ]
    if id_lugar is not None:
        conds.append(Pegue.id_lugar == id_lugar)
    if min_meses_vencidos is not None:
        conds.append(meses >= min_meses_vencidos)
    if estado == ESTADO_CORTADA:
        conds.append(cortada)
    elif estado == ESTADO_MOROSO:
        conds.extend([~cortada, meses >= umbral])
    elif estado == ESTADO_AL_DIA:
        conds.extend([~cortada, meses < umbral])

    base = (
        select(
            Pegue,
            Persona,
            meses.label("meses"),
            monto.label("monto"),
            cortada.label("cortada"),
        )
        .select_from(Pegue)
        .outerjoin(deuda, deuda.c.id_pegue == Pegue.id_pegue)
        .outerjoin(
            Titularidad,
            and_(
                Titularidad.id_pegue == Pegue.id_pegue,
                Titularidad.junta_id == junta_id,
                Titularidad.fecha_fin.is_(None),
            ),
        )
        .outerjoin(
            Persona,
            and_(Persona.id_persona == Titularidad.id_persona, Persona.junta_id == junta_id),
        )
        .where(*conds)
    )
    sub = base.subquery()

    total, total_adeudado, total_morosos = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(sub.c.monto), 0),
            func.coalesce(
                func.sum(
                    case(
                        (and_(sub.c.cortada.is_(False), sub.c.meses >= umbral), 1),
                        else_=0,
                    )
                ),
                0,
            ),
        ).select_from(sub)
    ).one()

    filas = db.execute(
        base.order_by(monto.desc(), Pegue.id_pegue)
        .offset((pagina - 1) * por_pagina)
        .limit(por_pagina)
    ).all()

    items = [
        MorosoFila(
            id_pegue=pegue.id_pegue,
            clave=padron.clave(persona.id_persona) if persona else None,
            titular=padron.persona_salida(persona) if persona else None,
            ubicacion=padron.ubicacion(db, pegue),
            estado=situacion(int(meses_fila or 0), bool(cortada_fila), umbral),
            meses_vencidos=int(meses_fila or 0),
            monto_adeudado=Decimal(monto_fila or 0),
        )
        for pegue, persona, meses_fila, monto_fila, cortada_fila in filas
    ]

    return MorosoListadoSalida(
        items=items,
        total=int(total or 0),
        total_adeudado=Decimal(total_adeudado or 0),
        total_morosos=int(total_morosos or 0),
        umbral_meses=umbral,
        periodo_actual=comunes.periodo_anio_mes(hoy.year, hoy.month),
    )


# ------------------------------------------------------- estado de cuenta


def estado_cuenta(db: Session, junta_id: int, id_pegue: int, anio: int) -> EstadoCuentaSalida:
    """CU-04 1a: situación de pagos de una conexión en un año (sin escribir)."""
    if not 1900 <= anio <= 2200:
        raise HTTPException(status_code=400, detail="Año fuera de rango.")

    pegue = padron.pegue_o_404(db, junta_id, id_pegue)
    hoy = date.today()
    umbral = umbral_mora(db, junta_id)

    pendientes = mensualidades.pendientes(db, junta_id, id_pegue)
    meses_vencidos = sum(1 for m in pendientes if (m.anio, m.mes) < (hoy.year, hoy.month))
    adeudado_total = sum((m.monto for m in pendientes), Decimal("0"))
    cortada = padron.corte_abierto(db, junta_id, id_pegue) is not None

    # Cuadrícula del año: mensualidad con su ingreso y su recibo (si se pagó).
    filas = db.execute(
        select(Mensualidad, Ingreso, Recibo)
        .outerjoin(Ingreso, Ingreso.id_ingreso == Mensualidad.id_ingreso)
        .outerjoin(Recibo, Recibo.id_ingreso == Mensualidad.id_ingreso)
        .where(
            Mensualidad.junta_id == junta_id,
            Mensualidad.id_pegue == id_pegue,
            Mensualidad.anio == anio,
        )
        .order_by(Mensualidad.mes)
    ).all()

    regularizaciones = (
        db.execute(
            select(RegularizacionHistorica)
            .where(
                RegularizacionHistorica.junta_id == junta_id,
                RegularizacionHistorica.id_pegue == id_pegue,
                RegularizacionHistorica.estado == "ACTIVA",
            )
            .order_by(
                RegularizacionHistorica.fecha_documento.desc(),
                RegularizacionHistorica.id.desc(),
            )
        )
        .scalars()
        .all()
    )

    def _reg_de_mes(mes_num: int) -> RegularizacionHistorica | None:
        periodo_mes = f"{anio:04d}-{mes_num:02d}"
        for reg in regularizaciones:
            if reg.periodo_desde <= periodo_mes <= reg.periodo_hasta:
                return reg
        return None

    por_mes = {m.mes: (m, ingreso, recibo) for m, ingreso, recibo in filas}
    meses: list[MesEstadoCuenta] = []
    pagado_en_anio = Decimal("0")
    pendiente_en_anio = Decimal("0")
    for mes in range(1, 13):
        trio = por_mes.get(mes)
        reg = _reg_de_mes(mes)
        if trio is None:
            if reg is not None:
                meses.append(
                    MesEstadoCuenta(
                        mes=mes,
                        estado="PAGADA",
                        fecha_pago=reg.fecha_documento,
                        anulado=False,
                    )
                )
            else:
                meses.append(MesEstadoCuenta(mes=mes, estado="SIN_GENERAR"))
            continue
        m, ingreso, recibo = trio
        if m.id_ingreso is None:
            if reg is not None:
                meses.append(
                    MesEstadoCuenta(
                        mes=mes,
                        estado="PAGADA",
                        fecha_pago=reg.fecha_documento,
                        anulado=False,
                    )
                )
                continue
            pendiente_en_anio += m.monto
            meses.append(MesEstadoCuenta(mes=mes, estado="PENDIENTE", monto=m.monto))
            continue
        pagado_en_anio += m.monto
        meses.append(
            MesEstadoCuenta(
                mes=mes,
                estado="PAGADA",
                monto=m.monto,
                fecha_pago=ingreso.fecha if ingreso else None,
                numero_recibo=recibo.numero if recibo else None,
                anulado=bool(ingreso is not None and ingreso.anulado_en is not None),
            )
        )

    titulares = [
        TitularEstadoCuenta(
            persona=padron.persona_salida(padron.persona_o_404(db, junta_id, t.id_persona)),
            fecha_inicio=t.fecha_inicio,
            fecha_fin=t.fecha_fin,
            vigente=t.fecha_fin is None,
            motivo=t.motivo,
        )
        for t in db.execute(
            select(Titularidad)
            .where(Titularidad.junta_id == junta_id, Titularidad.id_pegue == id_pegue)
            .order_by(Titularidad.fecha_inicio.desc(), Titularidad.id_titularidad.desc())
        )
        .scalars()
        .all()
    ]

    cortes = [
        CorteEstadoCuenta(
            fecha_corte=c.fecha_corte,
            motivo=c.motivo,
            fecha_reconexion=c.fecha_reconexion,
        )
        for c in db.execute(
            select(Corte)
            .where(Corte.junta_id == junta_id, Corte.id_pegue == id_pegue)
            .order_by(Corte.fecha_corte.desc(), Corte.id_corte.desc())
        )
        .scalars()
        .all()
    ]

    tareas = [
        TareaEstadoCuenta(
            descripcion=t.descripcion,
            valor_equivalente=t.valor_equivalente,
            fecha=t.fecha,
        )
        for t in db.execute(
            select(TareaConexion)
            .where(TareaConexion.junta_id == junta_id, TareaConexion.id_pegue == id_pegue)
            .order_by(TareaConexion.fecha, TareaConexion.id_tarea)
        )
        .scalars()
        .all()
    ]

    titular_vigente = next((t for t in titulares if t.vigente), None)
    ultimo = mensualidades.ultimo_mes_pagado(db, junta_id, id_pegue)
    return EstadoCuentaSalida(
        id_pegue=pegue.id_pegue,
        clave=padron.clave(titular_vigente.persona.id_persona) if titular_vigente else None,
        anio=anio,
        estado=situacion(meses_vencidos, cortada, umbral),
        cortada=cortada,
        ubicacion=padron.ubicacion(db, pegue),
        num_personas=pegue.num_personas,
        costo_conexion=pegue.costo_conexion,
        saldo_conexion=padron.saldo_conexion(db, junta_id, pegue),
        tareas=tareas,
        titulares=titulares,
        cortes=cortes,
        meses=meses,
        resumen=ResumenEstadoCuenta(
            pagado_en_anio=pagado_en_anio,
            pendiente_en_anio=pendiente_en_anio,
            adeudado_total=adeudado_total,
            meses_vencidos=meses_vencidos,
            generado_hasta=_generado_hasta(db, junta_id, id_pegue),
            ultimo_mes_pagado=MesAnio(anio=ultimo[0], mes=ultimo[1]) if ultimo else None,
        ),
        umbral_meses=umbral,
    )


def _generado_hasta(db: Session, junta_id: int, id_pegue: int) -> str | None:
    """Último período con mensualidad creada (avisa de meses sin generar)."""
    valor = db.scalar(
        select(func.max(Mensualidad.anio * 100 + Mensualidad.mes)).where(
            Mensualidad.junta_id == junta_id, Mensualidad.id_pegue == id_pegue
        )
    )
    if valor is None:
        return None
    return comunes.periodo_anio_mes(int(valor) // 100, int(valor) % 100)


# ------------------------------------------------- resumen para contabilidad


def resumen_abonados(db: Session, junta_id: int) -> ResumenAbonados:
    """Conteo de conexiones activas por estado (CU-05 2e: estado de abonados).

    Usa las mismas reglas que el listado de mora: corte gana sobre mora, y
    la mora usa el umbral configurable de la junta (D-049).
    """
    hoy = date.today()
    umbral = umbral_mora(db, junta_id)
    deuda = _consulta_deuda(junta_id, hoy)
    meses = func.coalesce(deuda.c.meses, 0)
    monto = func.coalesce(deuda.c.monto, 0)
    cortada = padron.existe_corte_abierto(junta_id, Pegue.id_pegue)

    total, cortadas, morosos, adeudado = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(case((cortada, 1), else_=0)), 0),
            func.coalesce(func.sum(case((and_(~cortada, meses >= umbral), 1), else_=0)), 0),
            func.coalesce(func.sum(monto), 0),
        )
        .select_from(Pegue)
        .outerjoin(deuda, deuda.c.id_pegue == Pegue.id_pegue)
        .where(
            Pegue.junta_id == junta_id,
            Pegue.id_estado_pegue == padron.id_estado(db, padron.ESTADO_ACTIVO),
        )
    ).one()

    total_n = int(total or 0)
    cortadas_n = int(cortadas or 0)
    morosos_n = int(morosos or 0)
    return ResumenAbonados(
        total_conexiones=total_n,
        al_dia=total_n - cortadas_n - morosos_n,
        moroso=morosos_n,
        cortada=cortadas_n,
        monto_adeudado=Decimal(adeudado or 0),
    )
