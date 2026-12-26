"""Generación del PDF del recibo (RF-07, RF-17).

Comprobante digital con los datos del recibo oficial de la junta: número,
cantidad en números y en letras, quién paga, quién es el titular, concepto,
lugar, fecha, espacios para las firmas de tesorería y presidencia y un QR
con el enlace de verificación pública (D-086). La impresión es opcional (la
junta no tiene impresora en el lugar de trabajo).
"""

from __future__ import annotations

import io
from datetime import date
from decimal import Decimal

import segno
from fpdf import FPDF

from app.services.cobros.comunes import nombre_mes
from app.services.cobros.letras import cantidad_a_letras


def formato_monto(monto: Decimal) -> str:
    return f"L {monto:,.2f}"


_REEMPLAZOS = {
    "\u2014": "-",  # —
    "\u2013": "-",  # –
    "\u2026": "...",  # …
    "\u201c": '"',
    "\u201d": '"',
    "\u2018": "'",
    "\u2019": "'",
    "\u00a0": " ",
}


def texto_pdf(valor: str) -> str:
    """Ajusta el texto a la codificación de las fuentes core (latin-1)."""
    for origen, destino in _REEMPLAZOS.items():
        valor = valor.replace(origen, destino)
    return valor.encode("latin-1", errors="replace").decode("latin-1")


def _fecha_larga(fecha: date) -> str:
    return f"{fecha.day} de {nombre_mes(fecha.month)} de {fecha.year}"


def _qr(url: str) -> io.BytesIO:
    """PNG del QR del enlace de verificación (segno, sin dependencias nativas)."""
    buffer = io.BytesIO()
    segno.make(url, error="m").save(buffer, kind="png", scale=8, border=4)
    buffer.seek(0)
    return buffer


class _Recibo(FPDF):  # noqa: N801 - extensión de fpdf2
    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("helvetica", "I", 8)
        self.set_text_color(90, 90, 90)
        self.cell(
            0,
            5,
            "Comprobante digital SGAF. Impresión opcional; conserve esta copia.",
            align="C",
        )


def construir_recibo(
    *,
    nombre_junta: str,
    codigo_junta: str,
    numero: int,
    fecha: date,
    nombre_pagador: str,
    concepto: str,
    detalle: list[tuple[str, Decimal]],
    total: Decimal,
    lugar: str | None,
    conexion: str | None,
    nombre_titular: str | None = None,
    clave_abonado: str | None = None,
    codigo_verificacion: str | None = None,
    url_verificacion: str | None = None,
) -> bytes:
    """Devuelve el PDF del recibo en bytes (sin escribir en disco)."""
    pdf = _Recibo(format="letter", unit="mm")
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(left=18, top=15, right=18)
    pdf.add_page()

    # --- Encabezado -------------------------------------------------------
    pdf.set_font("helvetica", "B", 13)
    pdf.multi_cell(0, 6, texto_pdf(nombre_junta.upper()), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("helvetica", "", 9)
    pdf.set_text_color(70, 70, 70)
    pdf.multi_cell(0, 5, texto_pdf(codigo_junta), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)

    pdf.set_draw_color(40, 40, 40)
    pdf.set_line_width(0.4)
    pdf.line(x1=18, y1=pdf.get_y(), x2=197, y2=pdf.get_y())
    pdf.ln(3)

    pdf.set_text_color(0, 0, 0)
    pdf.set_font("helvetica", "B", 12)
    pdf.cell(120, 7, "RECIBO DE PAGO", align="L")
    pdf.set_font("helvetica", "B", 12)
    pdf.cell(59, 7, f"No. {numero:06d}", align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)

    # --- Datos generales --------------------------------------------------
    pdf.set_font("helvetica", "", 10)
    pdf.cell(95, 6, texto_pdf(f"Fecha: {_fecha_larga(fecha)}"), new_x="RIGHT", new_y="TOP")
    pdf.cell(84, 6, texto_pdf(f"Lugar: {lugar or '—'}"), new_x="LMARGIN", new_y="NEXT")
    pdf.cell(95, 6, texto_pdf(f"Pagador: {nombre_pagador}"), new_x="RIGHT", new_y="TOP")
    pdf.cell(84, 6, texto_pdf(f"Concepto: {concepto}"), new_x="LMARGIN", new_y="NEXT")
    if nombre_titular:
        pdf.cell(0, 6, texto_pdf(f"Titular: {nombre_titular}"), new_x="LMARGIN", new_y="NEXT")
    partes_conexion = [
        p for p in (conexion, f"Clave {clave_abonado}" if clave_abonado else None, lugar) if p
    ]
    if partes_conexion:
        pdf.cell(
            0,
            6,
            texto_pdf("Conexión: " + " · ".join(partes_conexion)),
            new_x="LMARGIN",
            new_y="NEXT",
        )
    pdf.ln(3)

    # --- Detalle ----------------------------------------------------------
    pdf.set_font("helvetica", "B", 9)
    pdf.set_fill_color(238, 238, 238)
    pdf.cell(130, 7, "Detalle", border=1, fill=True)
    pdf.cell(49, 7, "Monto", border=1, fill=True, align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("helvetica", "", 10)
    for etiqueta, monto in detalle:
        pdf.cell(130, 7, texto_pdf(etiqueta), border=1)
        pdf.cell(49, 7, formato_monto(monto), border=1, align="R", new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("helvetica", "B", 11)
    pdf.cell(130, 8, "TOTAL PAGADO", border=1, fill=True)
    pdf.cell(
        49, 8, formato_monto(total), border=1, fill=True, align="R", new_x="LMARGIN", new_y="NEXT"
    )
    pdf.ln(4)

    # --- Cantidad en letras (RF-07) --------------------------------------
    pdf.set_font("helvetica", "B", 9)
    pdf.cell(0, 6, "CANTIDAD EN LETRAS", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("helvetica", "", 10)
    pdf.multi_cell(0, 6, texto_pdf(cantidad_a_letras(total).upper()), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)

    # --- Verificación pública con QR (D-086) ------------------------------
    if url_verificacion and codigo_verificacion:
        ancho_qr = 32
        # El bloque ocupa ~45 mm: si no cabe, se pasa de página para no
        # dibujar el QR sobre el pie ni sobre las firmas.
        if pdf.get_y() + 45 > pdf.page_break_trigger:
            pdf.add_page()
        y_qr = pdf.get_y()
        pdf.set_font("helvetica", "B", 9)
        pdf.cell(130, 6, "VERIFICACIÓN DEL RECIBO", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("helvetica", "", 9)
        pdf.multi_cell(
            130,
            5,
            texto_pdf(
                "Consulte la validez de este recibo en la página de la junta "
                f"o escaneando el código. Código: {codigo_verificacion}"
            ),
            new_x="LMARGIN",
            new_y="NEXT",
        )
        pdf.image(_qr(url_verificacion), x=197 - ancho_qr, y=y_qr, w=ancho_qr)
        pdf.set_xy(197 - ancho_qr, y_qr + ancho_qr + 1)
        pdf.set_font("helvetica", "", 7.5)
        pdf.set_text_color(90, 90, 90)
        pdf.multi_cell(
            ancho_qr,
            3.5,
            "Escanee para verificar validez",
            align="C",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        pdf.set_text_color(0, 0, 0)
        pdf.set_y(max(pdf.get_y(), y_qr + ancho_qr + 9))
        pdf.ln(3)

    # --- Firmas -----------------------------------------------------------
    pdf.set_font("helvetica", "", 10)
    if pdf.get_y() + 26 > pdf.page_break_trigger:
        pdf.add_page()
    y = pdf.get_y()
    pdf.line(x1=25, y1=y + 18, x2=85, y2=y + 18)
    pdf.line(x1=130, y1=y + 18, x2=190, y2=y + 18)
    pdf.set_xy(25, y + 19)
    pdf.cell(60, 5, "Tesorería", align="C")
    pdf.set_xy(130, y + 19)
    pdf.cell(60, 5, "Presidencia", align="C")

    return bytes(pdf.output())
