"""Contraseñas con Argon2id (D-029) y tokens opacos de sesión (D-028)."""

from __future__ import annotations

import hashlib
import secrets

from argon2 import PasswordHasher

_hasheador = PasswordHasher()

# Hash fantasma: se verifica cuando el usuario no existe para que el tiempo de
# respuesta sea similar al de un login válido (evita enumerar usuarios).
_HASH_FANTASMA = _hasheador.hash(secrets.token_hex(16))

DURACION_SESION_HORAS = 12


def hash_password(password: str) -> str:
    return _hasheador.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasheador.verify(password_hash, password)
    except Exception:  # noqa: BLE001 — contraseña incorrecta o hash corrupto
        return False


def verificar_password_fantasma(password: str) -> None:
    """Gasta tiempo comparable cuando el usuario no existe (anti-enumeración)."""
    try:
        _hasheador.verify(_HASH_FANTASMA, password)
    except Exception:  # noqa: BLE001 — cualquier fallo es indeseado aquí
        pass


def nuevo_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """SHA-256 del token: en BD nunca se guarda el token en claro."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
