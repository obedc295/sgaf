# SGAF — imagen única de producción (Fase 13, D-067).
#
# Etapa 1: compila el frontend (Node). Etapa 2: backend + `dist` en la
# misma imagen; FastAPI sirve la API y los estáticos del mismo origen.
# Documentación completa: docs/DEPLOYMENT.md.

FROM node:22-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.14-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app
WORKDIR /app

RUN groupadd --system sgaf && useradd --system --gid sgaf --home-dir /app sgaf

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY --from=frontend /build/dist ./frontend/dist

# Almacenamiento privado de recibos/documentos (volumen en compose).
RUN mkdir -p /archivos && chown sgaf:sgaf /archivos

ENV ARCHIVOS_DIR=/archivos \
    SGAF_FRONTEND_DIR=/app/frontend/dist \
    SGAF_DOCS=false

USER sgaf
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/salud', timeout=4)"

# Migraciones al arrancar (una sola instancia) y uvicorn con logs JSON.
CMD ["sh", "-c", "python -m alembic upgrade head && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --log-config /app/uvicorn_log.json --proxy-headers"]
