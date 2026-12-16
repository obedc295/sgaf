"""Límite de intentos de login en memoria (D-030).

Suficiente en un solo proceso (uvicorn sin workers múltiples). Si se escala
a varios procesos, migrar a BD o Redis. Las claves son nombres de usuario
en minúsculas; nunca se registran contraseñas.
"""

from __future__ import annotations

import threading
import time


class LimitadorIntentos:
    def __init__(self, max_intentos: int = 5, ventana_segundos: int = 900) -> None:
        self.max_intentos = max_intentos
        self.ventana_segundos = ventana_segundos
        self._fallos: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _activos(self, clave: str, ahora: float) -> list[float]:
        recientes = [t for t in self._fallos.get(clave, []) if ahora - t < self.ventana_segundos]
        if recientes:
            self._fallos[clave] = recientes
        else:
            self._fallos.pop(clave, None)
        return recientes

    def bloqueado(self, clave: str) -> bool:
        with self._lock:
            return len(self._activos(clave, time.monotonic())) >= self.max_intentos

    def registrar_fallo(self, clave: str) -> None:
        with self._lock:
            self._fallos.setdefault(clave, []).append(time.monotonic())

    def reiniciar(self, clave: str) -> None:
        with self._lock:
            self._fallos.pop(clave, None)

    def reiniciar_todo(self) -> None:
        with self._lock:
            self._fallos.clear()


limitador = LimitadorIntentos()
