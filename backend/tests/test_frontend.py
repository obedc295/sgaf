"""Pruebas del servicio de frontend estático (Fase 13, D-067).

Cubre el fallback de SPA, el servicio de archivos y los bloqueos de
prefijo de API y de traversal. La ruta catch-all solo se registra en
producción con `SGAF_FRONTEND_DIR`, así que aquí se prueba la función
directamente.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import HTTPException

from app.core.frontend import respuesta_frontend


@pytest.fixture
def dir_frontend(tmp_path: Path) -> Path:
    (tmp_path / "index.html").write_text("<html>SGAF</html>", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    return tmp_path


def test_sirve_archivo_estatico_si_existe(dir_frontend: Path) -> None:
    respuesta = respuesta_frontend(dir_frontend, "assets/app.js")
    assert respuesta.headers["content-type"].startswith("text/javascript")


def test_ruta_desconocida_sirve_index_para_la_spa(dir_frontend: Path) -> None:
    respuesta = respuesta_frontend(dir_frontend, "cobros/12")
    assert respuesta.headers["content-type"].startswith("text/html")


def test_prefijo_api_y_traversal_responden_404(dir_frontend: Path) -> None:
    with pytest.raises(HTTPException) as api:
        respuesta_frontend(dir_frontend, "api/v1/sin-ruta")
    assert api.value.status_code == 404

    secreto = dir_frontend.parent / "secreto.txt"
    secreto.write_text("no", encoding="utf-8")
    with pytest.raises(HTTPException) as fuga:
        respuesta_frontend(dir_frontend, "../secreto.txt")
    assert fuga.value.status_code == 404
