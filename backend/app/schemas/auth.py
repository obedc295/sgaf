"""Esquemas Pydantic de autenticación (entrada/salida de la API)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class LoginEntrada(BaseModel):
    nombre_usuario: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class MembresiaSalida(BaseModel):
    junta_id: int
    codigo: str
    nombre: str
    rol: str
    estado: str


class UsuarioSalida(BaseModel):
    id_usuario: int
    nombre_usuario: str


class LoginSalida(BaseModel):
    token: str
    expira_en: datetime
    usuario: UsuarioSalida
    membresias: list[MembresiaSalida]


class JuntaEntrada(BaseModel):
    junta_id: int


class JuntaSalida(BaseModel):
    junta_id: int
    codigo: str
    nombre: str
    rol: str
    permisos: list[str]


class SesionSalida(BaseModel):
    usuario: UsuarioSalida
    junta: JuntaSalida | None
    expira_en: datetime


class MiembroSalida(BaseModel):
    id_usuario: int
    nombre_usuario: str
    rol: str
    estado: str
    nombre_persona: str | None = None
