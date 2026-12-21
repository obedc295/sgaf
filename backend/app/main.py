"""Aplicación FastAPI de SGAF (monolito modular, D-002)."""

from __future__ import annotations

import os
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import api_v1
from app.core.db import _cargar_env


def _activo(clave: str) -> bool:
    """True solo si la variable existe y no es un valor falso explícito."""
    return os.environ.get(clave, "").strip().lower() in {"1", "true", "si", "yes"}


# Carga .env antes de leer la configuración (igual que hacía get_engine al
# primer uso): CORS_ORIGINS y SGAF_DOCS viven ahí.
_cargar_env()

# Documentación pública de la API (esquema, no datos). Cerrada por defecto
# fuera de desarrollo: SGAF_DOCS=true la habilita (D-065).
_docs = _activo("SGAF_DOCS")

app = FastAPI(
    title="SGAF — API",
    version="0.1.13",
    docs_url="/docs" if _docs else None,
    redoc_url="/redoc" if _docs else None,
    openapi_url="/openapi.json" if _docs else None,
)

# Orígenes permitidos para el frontend en desarrollo (D-031). En producción
# el frontend se sirve desde el mismo origen y la lista puede quedar vacía.
_origenes = [
    o.strip()
    for o in os.environ.get(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174",
    ).split(",")
    if o.strip()
]
if _origenes:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origenes,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.middleware("http")
async def cabeceras_seguridad(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Cabeceras defensivas básicas (OWASP): sin MIME sniffing, sin
    embeber en iframes y sin referer cruzado."""
    respuesta = await call_next(request)
    respuesta.headers.setdefault("X-Content-Type-Options", "nosniff")
    respuesta.headers.setdefault("X-Frame-Options", "DENY")
    respuesta.headers.setdefault("Referrer-Policy", "same-origin")
    return respuesta


app.include_router(api_v1)
