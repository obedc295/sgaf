"""Aplicación FastAPI de SGAF (monolito modular, D-002)."""

from __future__ import annotations

from fastapi import FastAPI

from app.api.auth import router as router_auth

app = FastAPI(title="SGAF — API", version="0.1.5")

app.include_router(router_auth)


@app.get("/api/salud")
def salud() -> dict[str, str]:
    """Chequeo público de vida (sin datos)."""
    return {"estado": "ok"}
