"""Aplicación FastAPI de SGAF (monolito modular, D-002)."""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as router_auth
from app.api.padron import router as router_padron

app = FastAPI(title="SGAF — API", version="0.1.7")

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

app.include_router(router_auth)
app.include_router(router_padron)


@app.get("/api/v1/salud")
def salud() -> dict[str, str]:
    """Chequeo público de vida (sin datos)."""
    return {"estado": "ok"}
