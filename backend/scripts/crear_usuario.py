"""Crea un usuario con membresía activa en una junta (Fase 13).

Uso (desde backend/ o con PYTHONPATH en el contenedor):

    python scripts/crear_usuario.py NOMBRE_USUARIO ROL [--junta ID]

La contraseña sale de la variable SGAF_PASSWORD o se pregunta con getpass
(sin quedar en el historial del shell). Idempotente en el sentido de que
falla con un mensaje claro si el usuario ya existe (no sobreescribe).

Ejemplo de primer acceso en producción:

    SGAF_PASSWORD='…' python scripts/crear_usuario.py admin ADMIN_JUNTA
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.db import get_engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models import Junta, Rol, Usuario, UsuarioJunta  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("nombre_usuario")
    parser.add_argument("rol", help="nombre del rol sembrado (p. ej. ADMIN_JUNTA)")
    parser.add_argument("--junta", type=int, default=None, help="id de la junta")
    args = parser.parse_args()

    password = os.environ.get("SGAF_PASSWORD") or getpass.getpass("Contraseña: ")
    if len(password) < 8:
        print("ERROR: la contraseña debe tener al menos 8 caracteres.", file=sys.stderr)
        return 1

    with Session(get_engine()) as db:
        if db.scalar(select(Usuario).where(Usuario.nombre_usuario == args.nombre_usuario)):
            print(f"ERROR: el usuario '{args.nombre_usuario}' ya existe.", file=sys.stderr)
            return 1
        rol = db.scalar(select(Rol).where(Rol.nombre == args.rol))
        if rol is None:
            print(f"ERROR: no existe el rol '{args.rol}'.", file=sys.stderr)
            return 1

        if args.junta is not None:
            junta = db.get(Junta, args.junta)
            if junta is None:
                print(f"ERROR: no existe la junta {args.junta}.", file=sys.stderr)
                return 1
        else:
            juntas = list(db.scalars(select(Junta).where(Junta.estado == "ACTIVA")).all())
            if len(juntas) != 1:
                print(
                    "ERROR: hay varias juntas activas; indica --junta con el id.",
                    file=sys.stderr,
                )
                return 1
            junta = juntas[0]

        usuario = Usuario(
            nombre_usuario=args.nombre_usuario,
            password_hash=hash_password(password),
            activo=True,
        )
        db.add(usuario)
        db.flush()
        db.add(
            UsuarioJunta(
                junta_id=junta.id_junta,
                id_usuario=usuario.id_usuario,
                id_rol=rol.id_rol,
                id_persona=None,
                estado="ACTIVA",
                fecha_incorporacion=date.today(),
            )
        )
        db.commit()
        print(
            f"Usuario '{args.nombre_usuario}' ({args.rol}) creado en la junta "
            f"{junta.nombre} (id {junta.id_junta})."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
