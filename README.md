# SGAF — Sistema de Gestión Administrativa y Financiera

Sistema modular para la gestión administrativa, operativa y financiera de
**Juntas Administradoras de Agua Potable**.

La primera instalación es para la **Junta Administradora de Agua Potable Aldea
Guadalajara** (Morocelí, El Paraíso, Honduras). La arquitectura es **multi-junta**
desde su concepción: cada junta tiene sus propios datos y el sistema impide el
acceso cruzado entre juntas.

**Documentación:**

- 📖 [Manual de Usuario](manuales/MANUAL_USUARIO.md) — para la junta: roles,
  acceso y guía paso a paso de cada sección.
- 🔧 [Manual de Instalación y Despliegue](manuales/MANUAL_INSTALACION.md) — para
  soporte técnico: requisitos, desarrollo, producción, pruebas y problemas
  comunes.

---

## Módulos

| Sección | Qué resuelve |
|---|---|
| **Inicio** | Tablero del mes: saldo, ingresos, egresos, deuda y estado de los abonados. |
| **Abonados y conexiones** | Padrón: alta en un paso, búsqueda, ficha, titularidades, cortes y reconexiones. |
| **Cobros y recibos** | Generación de mensualidades, cobro por conexión, recibos en PDF con QR de verificación y anulación de ingresos con motivo. |
| **Mora y estado de cuenta** | Listado de morosos y cuadrícula de 12 meses por conexión (saldo y mora calculados, nunca almacenados). |
| **Egresos** | Gastos con tipo de gasto, comprobante obligatorio, archivo adjunto y anulación con motivo. |
| **Contabilidad y cierres** | Mes de inicio contable y saldo inicial, control mensual, cierre secuencial con herencia de saldo, reapertura auditada y descarga del control en PDF. |
| **Informes y exportaciones** | Informe Financiero General (PDF/CSV), conciliación de talonarios y reporte de regularizaciones. |
| **Documentos** | Archivo privado de la junta e importación del padrón desde CSV/XLSX en cuatro pasos. |
| **Usuarios y roles** | Membresías por junta, roles y permisos. |

Principios invariants: **nada se borra** (todo se anula con usuario, fecha y
motivo), **sin pagos parciales**, dinero en `Decimal` y operaciones críticas
dentro de transacciones.

---

## Stack tecnológico

**Backend** — Python 3.14 · FastAPI · SQLAlchemy 2 · Alembic · Pydantic 2 ·
PostgreSQL 17 (psycopg 3) · `uvicorn` · Pytest, Ruff y Mypy.

**Frontend** — React 19 · TypeScript · Vite · Tailwind CSS 4 · TanStack Query ·
React Router 7 · Zod · **PWA**. Vitest y Playwright (E2E + accesibilidad).

**Infraestructura** — Docker Compose · Caddy 2 (proxy inverso y TLS con
Let's Encrypt) · respaldos de PostgreSQL y archivos privados con `pg_dump` y
cifrado GPG opcional.

---

## Estructura del repositorio

```text
├── compose.yaml              # Desarrollo local (postgres + API + Vite)
├── compose.prod.yaml         # Producción (postgres + API + Caddy)
├── Dockerfile                # Imagen multi-stage de producción
├── .env.example              # Variables de entorno (desarrollo)
├── .env.prod.example         # Variables de entorno (producción)
├── backend/
│   ├── app/
│   │   ├── api/v1/           # Rutas REST (auth, padron, cobros, mora, contabilidad…)
│   │   ├── core/             # Configuración, seguridad y sesiones
│   │   ├── models/           # Modelos SQLAlchemy
│   │   ├── schemas/          # Contratos Pydantic
│   │   └── services/         # Reglas de negocio
│   ├── migrations/           # Migraciones versionadas (Alembic)
│   ├── scripts/              # seed, crear_usuario, backup.sh, restaurar.sh
│   └── tests/                # Pruebas pytest
├── frontend/
│   ├── src/features/         # Módulos de la interfaz
│   ├── tests/                # Pruebas unitarias (Vitest)
│   └── e2e/                  # Pruebas end-to-end (Playwright)
├── manuales/                 # Manual de usuario y manual de instalación
├── caddy/                    # Caddyfile (proxy y TLS)
├── archivos/                 # Recibos y documentos privados (no versionado)
└── backups/                  # Respaldos (no versionado)
```

---

## Inicio rápido (desarrollo)

Requisitos: Docker con plugin `compose` v2 y puertos `5433`, `8001` y `5174`
libres.

```bash
git clone https://github.com/obedc295/sgaf.git
cd sgaf
cp .env.example .env
docker compose up -d
docker compose exec app python scripts/seed_dev.py
```

| URL | Qué |
|---|---|
| <http://localhost:5174> | Interfaz de usuario |
| <http://localhost:8001/api/v1/salud> | Chequeo de la API |
| <http://localhost:8001/docs> | Documentación OpenAPI (solo desarrollo) |

Usuarios de desarrollo (contraseña de `SGAF_DEV_PASSWORD`, defecto
`sgaf_dev_2026`): **`tesoreria`** (rol TESORERIA) y **`admin`** (ADMIN_JUNTA).

Detener: `docker compose down` · Empezar de cero: `docker compose down -v`.

---

## Pruebas y calidad de código

**Backend** (desde `backend/`, con `.venv` y PostgreSQL en `5433`):

```bash
../.venv/bin/ruff format --check .
../.venv/bin/ruff check .
../.venv/bin/mypy app scripts tests migrations/env.py
../.venv/bin/pytest
```

**Frontend** (desde `frontend/`):

```bash
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
```

**End-to-end** (levanta Vite y la API si no están corriendo):

```bash
npm run e2e
```

La integración continua (`.github/workflows/ci.yml`) ejecuta los tres bloques
en cada push/PR, además de validar el `compose.prod.yaml` y construir la imagen
de producción.

---

## Producción

```bash
cp .env.prod.example .env.prod   # completar secretos (nunca en Git)
docker compose --env-file .env.prod -f compose.prod.yaml build
docker compose --env-file .env.prod -f compose.prod.yaml up -d
```

Caddy sirve la aplicación en el puerto 80 y obtiene certificado HTTPS automático
cuando se configura el dominio en `caddy/Caddyfile` (por ejemplo
`sgaf-agua.duckdns.org`). El arranque aplica las migraciones de Alembic solo.
Respaldo y restauración: `backend/scripts/backup.sh` y
`backend/scripts/restaurar.sh`.

Detalle completo en el [Manual de Instalación](manuales/MANUAL_INSTALACION.md).

---

## Estado y licencia

- **Estado:** en desarrollo activo (versión `0.1.x`).
- **Licencia:** sin archivo `LICENSE` en el repositorio; los términos de uso
  están por definir.
