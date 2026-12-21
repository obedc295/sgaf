"""Servicio del frontend desde FastAPI (Fase 13, D-067).

En producción la API y la interfaz viven en el **mismo origen**: el backend
sirve `frontend/dist` y no hace falta un proxy inverso para los estáticos.
Solo se activa con `SGAF_FRONTEND_DIR`; en desarrollo y pruebas no se
registra la ruta catch-all y el comportamiento no cambia.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse, Response

INDICE = "index.html"


def respuesta_frontend(dir_base: Path, ruta: str) -> Response:
    """Sirve el archivo solicitado o `index.html` (fallback de SPA).

    - `api/…` responde 404: esos prefijos los atienden las rutas de la API
      (o no existen) y nunca deben devolver HTML.
    - Cualquier ruta que resuelva fuera de `dir_base` (traversal) responde
      404 sin salir del directorio del frontend.
    - Rutas desconocidas sirven `index.html` para que React Router resuelva
      en el cliente (deep links como `/cobros/12` al recargar).
    """
    if ruta.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")
    base = dir_base.resolve()
    destino = (base / ruta).resolve() if ruta else base
    if not destino.is_relative_to(base):
        raise HTTPException(status_code=404, detail="Not Found")
    if destino.is_file():
        return FileResponse(destino)
    indice = base / INDICE
    if not indice.is_file():
        raise HTTPException(status_code=404, detail="Frontend no compilado")
    return FileResponse(indice)
