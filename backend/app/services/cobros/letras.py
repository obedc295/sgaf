"""Cantidad en letras para el recibo (RF-07): español de Honduras.

Solo texto, sin dependencias: la junta imprime "L 1,250.00" y
"un mil doscientos cincuenta lempiras con 00/100".
"""

from __future__ import annotations

from decimal import Decimal

_UNIDADES = [
    "cero",
    "uno",
    "dos",
    "tres",
    "cuatro",
    "cinco",
    "seis",
    "siete",
    "ocho",
    "nueve",
    "diez",
    "once",
    "doce",
    "trece",
    "catorce",
    "quince",
    "dieciséis",
    "diecisiete",
    "dieciocho",
    "diecinueve",
]
_DECENAS = [
    "",
    "",
    "veinte",
    "treinta",
    "cuarenta",
    "cincuenta",
    "sesenta",
    "setenta",
    "ochenta",
    "noventa",
]
_CENTENAS = [
    "",
    "ciento",
    "doscientos",
    "trescientos",
    "cuatrocientos",
    "quinientos",
    "seiscientos",
    "setecientos",
    "ochocientos",
    "novecientos",
]


def _hasta_mil(n: int) -> str:
    """0 a 999 en letras."""
    if n == 0:
        return "cero"
    if n == 100:
        return "cien"
    partes: list[str] = []
    centenas, resto = divmod(n, 100)
    if centenas:
        partes.append(_CENTENAS[centenas])
    if resto:
        if resto < 20:
            partes.append(_UNIDADES[resto])
        else:
            decena, unidad = divmod(resto, 10)
            if unidad == 0:
                partes.append(_DECENAS[decena])
            elif decena == 2:
                partes.append(f"veinti{_UNIDADES[unidad]}")
            else:
                partes.append(f"{_DECENAS[decena]} y {_UNIDADES[unidad]}")
    return " ".join(partes)


def entero_a_letras(n: int) -> str:
    """Entero no negativo en letras (hasta millones)."""
    if n < 0:
        raise ValueError("No se escriben números negativos en letras")
    if n == 0:
        return "cero"
    if n >= 1_000_000_000:
        raise ValueError("Cantidad fuera de rango")

    partes: list[str] = []
    millones, resto = divmod(n, 1_000_000)
    miles, unidades = divmod(resto, 1_000)

    if millones:
        texto = "un millón" if millones == 1 else f"{_hasta_mil(millones)} millones"
        partes.append(texto)
    if miles:
        partes.append("mil" if miles == 1 else f"{_hasta_mil(miles)} mil")
    if unidades:
        partes.append(_hasta_mil(unidades))
    return " ".join(partes)


def cantidad_a_letras(monto: Decimal) -> str:
    """`1250.00` → `un mil doscientos cincuenta lempiras con 00/100`."""
    entero = int(monto)
    centavos = int((monto - entero) * 100 + Decimal("0.5"))
    if centavos == 100:
        entero += 1
        centavos = 0
    lempiras = "lempira" if entero == 1 else "lempiras"
    return f"{entero_a_letras(entero)} {lempiras} con {centavos:02d}/100"
