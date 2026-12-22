"""Versionado de la API: todas las rutas viven bajo `/api/v1` (D-041).

Estructura:

- `api_v1` es el router único que `app.main` monta en la aplicación.
- Cada módulo que declara rutas (`auth`, `salud`, `padron/*`, `cobros/*`)
  crea su `APIRouter(prefix="/api/v1", tags=[...])`: el prefijo y las
  etiquetas de documentación se definen junto a las rutas que las usan.
- Los `__init__.py` de paquete (`padron`, `cobros`) solo agregan routers y
  no llevan prefijo, para no duplicar `/api/v1`.

Al añadir una versión futura (`app/api/v2/`) podrá convivir con esta
mientras se migran los consumidores.
"""

from __future__ import annotations

from fastapi import APIRouter

from . import auth, salud, usuarios
from .cobros import router as router_cobros
from .contabilidad import router as router_contabilidad
from .documentos import router as router_documentos
from .importaciones import router as router_importaciones
from .informes import router as router_informes
from .mora import router as router_mora
from .padron import router as router_padron

api_v1 = APIRouter()
api_v1.include_router(auth.router)
api_v1.include_router(salud.router)
api_v1.include_router(usuarios.router)
api_v1.include_router(router_padron)
api_v1.include_router(router_cobros)
api_v1.include_router(router_mora)
api_v1.include_router(router_contabilidad)
api_v1.include_router(router_informes)
api_v1.include_router(router_documentos)
api_v1.include_router(router_importaciones)
