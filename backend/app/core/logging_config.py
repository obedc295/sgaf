"""Logs en JSON (Fase 13): legibles por máquinas y sin datos sensibles.

`configurar_logging()` se ejecuta al importar la aplicación y deja el logger
raíz con un manejador JSON (stdout). En contenedor, `uvicorn_log.json`
aplica el mismo formateador al acceso y a los errores de uvicorn sin
deshabilitar los loggers de la app (`disable_existing_loggers: false`).

Revisión de sensibilidad (Fase 13): los únicos mensajes con contexto de
usuario son los de login fallido (nombre de usuario e IP, nunca la
contraseña) y excepciones de generación de PDF; las cabeceras
`Authorization` no se registran en ninguna parte.
"""

from __future__ import annotations

import json
import logging
import sys
from datetime import UTC, datetime


class FormateadorJson(logging.Formatter):
    """Una línea JSON por evento con los campos que uvicorn agrega al acceso."""

    def format(self, registro: logging.LogRecord) -> str:
        salida: dict[str, object] = {
            "ts": datetime.now(UTC).isoformat(timespec="seconds"),
            "nivel": registro.levelname,
            "logger": registro.name,
            "mensaje": registro.getMessage(),
        }
        # Campos del registro de acceso de uvicorn (method/path/status/client).
        for origen, destino in (
            ("method", "metodo"),
            ("path", "ruta"),
            ("status", "estado"),
            ("client", "cliente"),
        ):
            if hasattr(registro, origen):
                salida[destino] = getattr(registro, origen)
        if registro.exc_info:
            salida["excepcion"] = self.formatException(registro.exc_info)
        return json.dumps(salida, ensure_ascii=False)


def configurar_logging() -> None:
    """Activa el manejador JSON en el logger raíz (stdout, un evento por línea)."""
    raiz = logging.getLogger()
    if any(isinstance(h, logging.StreamHandler) for h in raiz.handlers):
        return  # ya configurado (import repetido o test)
    manejador = logging.StreamHandler(sys.stdout)
    manejador.setFormatter(FormateadorJson())
    raiz.addHandler(manejador)
    raiz.setLevel(logging.INFO)
