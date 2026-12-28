"""Generación de PDF de informes (Fase 10: RF-11, RF-12, RNF-07).

Se generan al vuelo, sin escribir en `ARCHIVOS_DIR`: a diferencia del
recibo (D-042/D-045), el informe no es un documento numerado sino una
vista regenerable de datos que ya están en la base (D-057). Se reutiliza
el saneado latin-1 del recibo (`texto_pdf`).
"""

from __future__ import annotations

from fpdf import FPDF

from app.schemas.egresos import ControlMensualSalida, MovimientoControl
from app.schemas.informes import InformeFinancieroSalida
from app.services.cobros.pdf import formato_monto, texto_pdf


def _cortar(texto: str, maximo: int) -> str:
    return texto if len(texto) <= maximo else texto[: maximo - 1] + "…"


class _Informe(FPDF):  # noqa: N801 - extensión de fpdf2
    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("helvetica", "I", 8)
        self.set_text_color(90, 90, 90)
        self.cell(0, 5, "Generado por SGAF. Documento de la junta; conserve su copia.", align="C")


def _apertura(
    pdf: _Informe, nombre_junta: str, codigo_junta: str, titulo: str, subtitulo: str
) -> None:
    pdf.set_font("helvetica", "B", 13)
    pdf.multi_cell(0, 6, texto_pdf(nombre_junta.upper()), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("helvetica", "", 9)
    pdf.set_text_color(70, 70, 70)
    pdf.multi_cell(0, 5, texto_pdf(codigo_junta), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    pdf.set_draw_color(40, 40, 40)
    pdf.set_line_width(0.4)
    pdf.line(x1=15, y1=pdf.get_y(), x2=200, y2=pdf.get_y())
    pdf.ln(3)
    pdf.set_text_color(0, 0, 0)
    pdf.set_font("helvetica", "B", 12)
    pdf.multi_cell(0, 7, texto_pdf(titulo), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("helvetica", "", 10)
    pdf.set_text_color(70, 70, 70)
    pdf.multi_cell(0, 6, texto_pdf(subtitulo), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(0, 0, 0)
    pdf.ln(2)


def _seccion(pdf: _Informe, titulo: str) -> None:
    pdf.ln(2)
    pdf.set_font("helvetica", "B", 10)
    pdf.set_fill_color(238, 238, 238)
    pdf.cell(0, 7, texto_pdf(titulo), fill=True, new_x="LMARGIN", new_y="NEXT")
    pdf.ln(1)


def _fila_clave_valor(
    pdf: _Informe, etiqueta: str, valor: str, *, negrita: bool = False, ancho_etiqueta: int = 95
) -> None:
    pdf.set_font("helvetica", "B" if negrita else "", 10)
    pdf.cell(ancho_etiqueta, 6, texto_pdf(etiqueta), new_x="END", new_y="LAST")
    pdf.set_font("helvetica", "B" if negrita else "", 10)
    pdf.cell(0, 6, texto_pdf(valor), new_x="LMARGIN", new_y="NEXT")


def _encabezado_tabla(
    pdf: _Informe, anchos: tuple[int, ...], titulos: tuple[str, ...]
) -> None:
    pdf.set_font("helvetica", "B", 8)
    pdf.set_fill_color(238, 238, 238)
    for ancho, texto in zip(anchos, titulos, strict=True):
        pdf.cell(ancho, 6, texto_pdf(texto), border=1, fill=True, align="C")
    pdf.ln()
    pdf.set_font("helvetica", "", 8)


def _tabla_movimientos(pdf: _Informe, movimientos: list[MovimientoControl]) -> None:
    anchos = (10, 22, 64, 40, 25, 25)
    titulos = ("N°", "Fecha", "Descripción", "Referencia", "Ingreso", "Egreso")
    if pdf.get_y() + 11.5 > pdf.page_break_trigger:
        pdf.add_page()
    _encabezado_tabla(pdf, anchos, titulos)
    for m in movimientos:
        if pdf.get_y() + 5.5 > pdf.page_break_trigger:
            pdf.add_page()
            _encabezado_tabla(pdf, anchos, titulos)
        fecha = m.fecha.strftime("%d/%m/%Y")
        desc = _cortar(m.descripcion, 40)
        ref = _cortar(m.referencia or "—", 28)
        ingreso = formato_monto(m.monto) if m.tipo == "INGRESO" else ""
        egreso = formato_monto(m.monto) if m.tipo == "EGRESO" else ""
        for ancho, texto, alineado in zip(
            anchos,
            (str(m.numero), fecha, desc, ref, ingreso, egreso),
            ("C", "C", "L", "L", "R", "R"),
            strict=True,
        ):
            pdf.cell(ancho, 5.5, texto_pdf(texto), border=1, align=alineado)
        pdf.ln()


def _tabla_anulados(pdf: _Informe, anulados: list[MovimientoControl]) -> None:
    anchos = (8, 19, 15, 40, 32, 22, 50)
    titulos = ("N°", "Fecha", "Tipo", "Descripción", "Referencia", "Monto", "Motivo de anulación")
    if pdf.get_y() + 11.5 > pdf.page_break_trigger:
        pdf.add_page()
    _encabezado_tabla(pdf, anchos, titulos)
    for m in anulados:
        if pdf.get_y() + 5.5 > pdf.page_break_trigger:
            pdf.add_page()
            _encabezado_tabla(pdf, anchos, titulos)
        fecha = m.fecha.strftime("%d/%m/%Y")
        tipo = "Ingreso" if m.tipo == "INGRESO" else "Egreso"
        desc = _cortar(m.descripcion, 25)
        ref = _cortar(m.referencia or "—", 22)
        monto = formato_monto(m.monto)
        motivo = _cortar(m.motivo_anulacion or "—", 32)
        for ancho, texto, alineado in zip(
            anchos,
            (str(m.numero), fecha, tipo, desc, ref, monto, motivo),
            ("C", "C", "C", "L", "L", "R", "L"),
            strict=True,
        ):
            pdf.cell(ancho, 5.5, texto_pdf(texto), border=1, align=alineado)
        pdf.ln()


def construir_control(
    *, nombre_junta: str, codigo_junta: str, control: ControlMensualSalida
) -> bytes:
    """RF-11: Control de Ingresos y Egresos del período, listo para imprimir."""
    pdf = _Informe(format="letter", unit="mm")
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(left=15, top=15, right=15)
    pdf.add_page()

    _apertura(
        pdf,
        nombre_junta,
        codigo_junta,
        "CONTROL DE INGRESOS Y EGRESOS",
        f"Período: {control.periodo} · Estado: {control.estado.title()}",
    )

    _seccion(pdf, "Saldos")
    _fila_clave_valor(
        pdf,
        "Saldo anterior (saldo inicial)",
        formato_monto(control.saldo_inicial) if control.saldo_inicial is not None else "—",
    )
    _fila_clave_valor(
        pdf,
        "Ingresos del mes (vigentes)",
        f"{formato_monto(control.ingresos.vigentes_monto)} ({control.ingresos.vigentes_cantidad})",
    )
    _fila_clave_valor(
        pdf,
        "Egresos del mes (vigentes)",
        f"{formato_monto(control.egresos.vigentes_monto)} ({control.egresos.vigentes_cantidad})",
    )
    _fila_clave_valor(
        pdf,
        "Saldo del mes",
        formato_monto(control.saldo_final) if control.saldo_final is not None else "—",
        negrita=True,
    )
    _fila_clave_valor(
        pdf,
        "Movimientos anulados (no suman)",
        f"Ingresos {control.ingresos.anulados_cantidad} por "
        f"{formato_monto(control.ingresos.anulados_monto)} · Egresos "
        f"{control.egresos.anulados_cantidad} por "
        f"{formato_monto(control.egresos.anulados_monto)}",
    )

    vigentes = [m for m in control.movimientos if not m.anulado]
    anulados = [m for m in control.movimientos if m.anulado]

    _seccion(pdf, f"Movimientos de {control.periodo}")
    if vigentes:
        _tabla_movimientos(pdf, vigentes)
    else:
        pdf.set_font("helvetica", "I", 9)
        pdf.multi_cell(
            0, 5, "Sin movimientos vigentes en el período.", new_x="LMARGIN", new_y="NEXT"
        )

    if anulados:
        _seccion(pdf, "Movimientos anulados (no suman al saldo)")
        _tabla_anulados(pdf, anulados)

    if pdf.get_y() + 28 > pdf.page_break_trigger:
        pdf.add_page()
    pdf.ln(6)
    pdf.set_font("helvetica", "", 10)
    y = pdf.get_y()
    pdf.line(x1=20, y1=y + 16, x2=80, y2=y + 16)
    pdf.line(x1=135, y1=y + 16, x2=195, y2=y + 16)
    pdf.set_xy(20, y + 17)
    pdf.cell(60, 5, "Tesorería", align="C")
    pdf.set_xy(135, y + 17)
    pdf.cell(60, 5, "Presidencia", align="C")

    return bytes(pdf.output())


def construir_informe(
    *, nombre_junta: str, codigo_junta: str, informe: InformeFinancieroSalida
) -> bytes:
    """RF-12: Informe Financiero General (abonados, balance y notas)."""
    pdf = _Informe(format="letter", unit="mm")
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(left=15, top=15, right=15)
    pdf.add_page()

    estado = "PRELIMINAR (mes abierto)" if informe.estado == "ABIERTO" else "CERRADO"
    _apertura(
        pdf,
        nombre_junta,
        codigo_junta,
        "INFORME FINANCIERO GENERAL",
        f"Período: {informe.periodo} · Estado: {estado}",
    )

    a = informe.abonados
    _seccion(pdf, "1. Estado de los abonados")
    _fila_clave_valor(pdf, "Conexiones activas", str(a.total_conexiones))
    _fila_clave_valor(pdf, "Al día", str(a.al_dia))
    _fila_clave_valor(pdf, "Morosos", str(a.moroso))
    _fila_clave_valor(pdf, "Cortadas", str(a.cortada))
    _fila_clave_valor(pdf, "Deuda total de la mora", formato_monto(a.monto_adeudado), negrita=True)

    _seccion(pdf, "2. Balance de ingresos y egresos")
    _fila_clave_valor(
        pdf,
        "Saldo anterior (saldo inicial)",
        formato_monto(informe.saldo_inicial) if informe.saldo_inicial is not None else "—",
    )
    _fila_clave_valor(
        pdf,
        "Ingresos del período (vigentes)",
        f"{formato_monto(informe.ingresos.vigentes_monto)} ({informe.ingresos.vigentes_cantidad})",
        negrita=True,
    )
    for t in informe.ingresos_por_concepto:
        pdf.set_font("helvetica", "", 9)
        pdf.cell(10, 5.5, "", new_x="END", new_y="LAST")
        pdf.cell(95, 5.5, texto_pdf(f"· {t.concepto} ({t.cantidad})"), new_x="END", new_y="LAST")
        pdf.cell(
            0, 5.5, texto_pdf(formato_monto(t.monto)), align="R", new_x="LMARGIN", new_y="NEXT"
        )
    _fila_clave_valor(
        pdf,
        "Egresos del período (vigentes)",
        f"{formato_monto(informe.egresos.vigentes_monto)} ({informe.egresos.vigentes_cantidad})",
        negrita=True,
    )
    for t in informe.egresos_por_concepto:
        pdf.set_font("helvetica", "", 9)
        pdf.cell(10, 5.5, "", new_x="END", new_y="LAST")
        pdf.cell(95, 5.5, texto_pdf(f"· {t.concepto} ({t.cantidad})"), new_x="END", new_y="LAST")
        pdf.cell(
            0, 5.5, texto_pdf(formato_monto(t.monto)), align="R", new_x="LMARGIN", new_y="NEXT"
        )
    _fila_clave_valor(
        pdf,
        "Saldo final del período",
        formato_monto(informe.saldo_final) if informe.saldo_final is not None else "—",
        negrita=True,
    )
    pdf.set_font("helvetica", "I", 8)
    pdf.set_text_color(90, 90, 90)
    pdf.multi_cell(
        0,
        5,
        texto_pdf(
            f"Ingresos anulados: {informe.ingresos.anulados_cantidad} por "
            f"{formato_monto(informe.ingresos.anulados_monto)}. Egresos anulados: "
            f"{informe.egresos.anulados_cantidad} por "
            f"{formato_monto(informe.egresos.anulados_monto)} (no suman al balance)."
        ),
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.set_text_color(0, 0, 0)

    _seccion(pdf, "3. Notas aclaratorias")
    pdf.set_font("helvetica", "", 10)
    notas = informe.notas_aclaratorias or "Sin notas registradas para este período."
    pdf.multi_cell(0, 5.5, texto_pdf(notas), new_x="LMARGIN", new_y="NEXT")

    pdf.ln(8)
    pdf.set_font("helvetica", "", 9)
    firmas = ("Presidencia", "Vicepresidencia", "Secretaría", "Tesorería", "Fiscalía")
    y = pdf.get_y()
    posiciones = ((20, 0), (85, 0), (150, 0), (45, 22), (125, 22))
    for nombre, (x, dy) in zip(firmas, posiciones, strict=True):
        pdf.line(x1=x, y1=y + dy + 12, x2=x + 50, y2=y + dy + 12)
        pdf.set_xy(x, y + dy + 13)
        pdf.cell(50, 5, nombre, align="C")
    pdf.set_xy(15, y + 42)
    pdf.set_font("helvetica", "I", 8)
    pdf.set_text_color(90, 90, 90)
    pdf.multi_cell(
        0,
        5,
        texto_pdf("El informe financiero general se firma por los miembros de la junta."),
        new_x="LMARGIN",
        new_y="NEXT",
    )

    return bytes(pdf.output())
