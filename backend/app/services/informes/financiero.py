"""Informes operativos y financieros (Fase 10: tablero, RF-11, RF-12).

Todo se calcula en el momento de la consulta desde los movimientos
registrados; no se guardan saldos derivados (D-011, D-053). El control
mensual y el estado de abonados reutilizan `services.contabilidad.cierres`
para que las cifras del tablero, la pantalla y el PDF sean idénticas.
"""

from __future__ import annotations

import calendar
import csv
import io
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Concepto, Egreso, Ingreso
from app.schemas.abonados import AbonadoListadoSalida
from app.schemas.conexiones import ConexionSalida
from app.schemas.egresos import TotalConcepto
from app.schemas.informes import InformeFinancieroSalida, ResumenInicioSalida
from app.schemas.mora import MorosoListadoSalida
from app.services.cobros import mora
from app.services.contabilidad import cierres
from app.services.padron import abonados as padron_abonados

# Filas máximas de un listado exportado (el servicio pagina por HTTP en 100;
# el CSV necesita el conjunto completo con los mismos filtros).
LIMITE_EXPORTACION = 50_000


def _rango(anio: int, mes: int) -> tuple[date, date]:
    inicio = date(anio, mes, 1)
    fin = date(anio, mes, calendar.monthrange(anio, mes)[1])
    return inicio, fin


def _por_concepto(
    db: Session, junta_id: int, inicio: date, fin: date, es_ingreso: bool
) -> list[TotalConcepto]:
    """Totales vigentes por concepto del período (RF-10, RF-12)."""
    modelo = Ingreso if es_ingreso else Egreso
    filas = db.execute(
        select(
            modelo.id_concepto,
            Concepto.nombre,
            func.coalesce(func.sum(modelo.monto), 0),
            func.count(),
        )
        .join(Concepto, Concepto.id_concepto == modelo.id_concepto)
        .where(
            modelo.junta_id == junta_id,
            modelo.fecha >= inicio,
            modelo.fecha <= fin,
            modelo.anulado_en.is_(None),
        )
        .group_by(modelo.id_concepto, Concepto.nombre)
        .order_by(func.sum(modelo.monto).desc())
    ).all()
    return [
        TotalConcepto(
            id_concepto=id_c,
            concepto=nombre,
            monto=Decimal(monto or 0),
            cantidad=int(cantidad),
        )
        for id_c, nombre, monto, cantidad in filas
    ]


def resumen_inicio(db: Session, junta_id: int) -> ResumenInicioSalida:
    """Tablero de Inicio: mes en curso + estado de abonados (sin movimientos)."""
    hoy = date.today()
    control = cierres.control_mensual(db, junta_id, hoy.year, hoy.month, con_movimientos=False)
    return ResumenInicioSalida(
        periodo=control.periodo,
        ingresos=control.ingresos,
        egresos=control.egresos,
        saldo_inicial=control.saldo_inicial,
        saldo_final=control.saldo_final,
        abonados=control.abonados,
    )


def informe_financiero(db: Session, junta_id: int, anio: int, mes: int) -> InformeFinancieroSalida:
    """RF-12: control del período + estado de abonados + notas + desgloses."""
    control = cierres.control_mensual(db, junta_id, anio, mes, con_movimientos=False)
    inicio, fin = _rango(anio, mes)
    return InformeFinancieroSalida(
        anio=anio,
        mes=mes,
        periodo=control.periodo,
        estado=control.estado,
        cerrado_en=control.cerrado_en,
        notas_aclaratorias=control.notas_aclaratorias,
        saldo_inicial=control.saldo_inicial,
        saldo_final=control.saldo_final,
        ingresos=control.ingresos,
        ingresos_por_concepto=_por_concepto(db, junta_id, inicio, fin, es_ingreso=True),
        egresos=control.egresos,
        egresos_por_concepto=_por_concepto(db, junta_id, inicio, fin, es_ingreso=False),
        abonados=control.abonados,
    )


# ------------------------------------------------------------- exportación


def _celda(valor: object) -> str:
    """Sanea una celda contra inyección de fórmulas en hojas de cálculo."""
    texto = "" if valor is None else str(valor)
    if texto and texto[0] in ("=", "+", "@", "\t", "\r"):
        return f"'{texto}"
    if texto.startswith("-"):
        try:
            Decimal(texto)
        except Exception:  # noqa: BLE001 - cualquier no-numérico se marca
            return f"'{texto}"
    return texto


def _csv(encabezado: list[str], filas: list[list[object]]) -> str:
    """CSV UTF-8 con BOM (Excel lo abre sin configuración; D-058)."""
    buffer = io.StringIO(newline="")
    escritor = csv.writer(buffer, quoting=csv.QUOTE_MINIMAL)
    escritor.writerow(encabezado)
    for fila in filas:
        escritor.writerow([_celda(c) for c in fila])
    return "\ufeff" + buffer.getvalue()


def csv_abonados(
    db: Session,
    junta_id: int,
    *,
    q: str | None,
    estado: str | None,
    id_lugar: int | None,
    sin_personas: bool,
    cortado: bool,
) -> str:
    """Listado de abonados completo con los filtros del CU-02 2d."""
    listado: AbonadoListadoSalida = padron_abonados.listar_abonados(
        db,
        junta_id,
        q=q,
        estado=estado,
        id_lugar=id_lugar,
        sin_personas=sin_personas,
        cortado=cortado,
        pagina=1,
        por_pagina=LIMITE_EXPORTACION,
    )
    filas: list[list[object]] = []
    for item in listado.items:
        p = item.persona
        conexiones: list[ConexionSalida | None] = list(item.conexiones) or [None]
        for c in conexiones:
            filas.append(
                [
                    p.clave,
                    p.nombre_completo,
                    p.identidad or "",
                    p.telefono or "",
                    c.id_pegue if c else "",
                    c.ubicacion or "" if c else "",
                    c.estado if c else "",
                    "Sí" if c and c.cortada else "No",
                    c.num_personas if c and c.num_personas is not None else "",
                    f"{c.costo_conexion:.2f}" if c else "",
                ]
            )
    return _csv(
        [
            "Clave",
            "Nombre",
            "Identidad",
            "Teléfono",
            "Conexión",
            "Lugar",
            "Estado",
            "Cortada",
            "Personas",
            "Costo conexión",
        ],
        filas,
    )


def csv_morosos(
    db: Session,
    junta_id: int,
    *,
    estado: str | None,
    id_lugar: int | None,
    min_meses_vencidos: int | None,
) -> str:
    """Reporte de cobro completo con los filtros del CU-04 pasos 3–5."""
    listado: MorosoListadoSalida = mora.listado_morosos(
        db,
        junta_id,
        estado=estado,
        id_lugar=id_lugar,
        min_meses_vencidos=min_meses_vencidos,
        pagina=1,
        por_pagina=LIMITE_EXPORTACION,
    )
    filas: list[list[object]] = []
    for f in listado.items:
        filas.append(
            [
                f.clave or "",
                f.titular.nombre_completo if f.titular else "Sin titular",
                f.titular.telefono if f.titular and f.titular.telefono else "",
                f.ubicacion or "",
                f.estado,
                f.meses_vencidos,
                f"{f.monto_adeudado:.2f}",
            ]
        )
    return _csv(
        [
            "Clave",
            "Titular",
            "Teléfono",
            "Lugar",
            "Estado",
            "Meses vencidos",
            "Monto adeudado",
        ],
        filas,
    )
