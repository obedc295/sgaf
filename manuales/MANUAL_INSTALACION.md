# Manual de Instalación y Despliegue — SGAF

**Sistema de Gestión Administrativa y Financiera para Juntas de Agua Potable**

Guía técnica para instalar, levantar, probar y desplegar SGAF. Está dirigida a
soporte técnico y desarrolladores. La guía orientada a la junta está en
[`MANUAL_USUARIO.md`](MANUAL_USUARIO.md).

---

## 1. Requisitos previos

| Requisito | Versión usada en el repositorio | Notas |
|---|---|---|
| **Docker Engine** | Cualquier versión reciente con soporte de `build` | Debe estar en ejecución (daemon activo). |
| **Docker Compose** | Plugin v2 (`docker compose`, sin guion) | Verificar con `docker compose version`. |
| **Git** | cualquier versión reciente | Para clonar y actualizar el código. |
| **Node.js** | **22** (imágenes `node:22-alpine`, CI con `node-version: 22`) | Solo si se corre el frontend en el host; el resto lo hace Docker. |
| **npm** | incluido con Node 22 | Se usa `npm ci` (respeta `package-lock.json`). |
| **Python** | **3.14** (`python:3.14-slim`, `target-version = "py314"`) | Solo para correr backend, lint o pruebas en el host. |
| **PostgreSQL** | **17** (`postgres:17-alpine`) | No requiere instalación: corre en contenedor. |
| **Puertos libres** | `5433`, `8001`, `5174` (desarrollo) · `80`, `443` (producción) | El 5173 y el 8000 se evitan a propósito por colisiones con otros proyectos. |

Opcionales en el host: `pg_dump`/`pg_restore`/`psql` (respaldos), `gpg`
(cifrado de respaldos). Si no existen, los scripts trabajan dentro del
contenedor de PostgreSQL.

---

## 2. Arquitectura general

Monolito modular en capas bien definidas (sin microservicios):

```
                    ┌──────────────────────────────────────────┐
   Navegador  ───►  │ Caddy (producción) :80/:443  →  app:8000 │
                    │ Desarrollo: Vite :5174 ──proxy──► app:8001│
                    └──────────────────────────────────────────┘
                                        │
                    ┌──────────────────────────────────────────┐
                    │  FastAPI (uvicorn) — API REST /api/v1     │
                    │  + estáticos del frontend (producción)    │
                    │  SQLAlchemy 2 · Alembic · Pydantic 2      │
                    └──────────────────────────────────────────┘
                                        │
                    ┌──────────────────────────────────────────┐
                    │  PostgreSQL 17 (volumen pgdata)           │
                    │  + ARCHIVOS_DIR (recibos, comprobantes)   │
                    └──────────────────────────────────────────┘
```

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS 4 + TanStack Query + React Router 7 + Zod. **PWA** (el *service worker* solo se registra en producción). |
| Backend | FastAPI / Starlette, SQLAlchemy 2 (ORM declarativo), Alembic (migraciones versionadas), Pydantic 2 (montos con `Decimal`, nunca `float`), `uvicorn` con `--reload` en desarrollo. |
| Base de datos | PostgreSQL 17 con driver `psycopg` 3. Aislamiento por junta (`junta_id`) en todas las entidades operativas. |
| Proxy / TLS | Caddy 2 (proxy inverso y certificados Let's Encrypt automáticos con dominio). |
| Almacenamiento | Archivos privados en `ARCHIVOS_DIR` (por defecto `<raíz>/archivos`), respaldos en `backups/`. Un adaptador S3 queda como futuro, sin cambiar la lógica de negocio. |
| Calidad | `ruff`, `mypy`, `pytest` (backend) · `oxlint`, `tsc`, `vitest`, `Playwright` (frontend). |

Versiones de dependencias fijadas en:

- `backend/requirements.txt` (runtime) y `backend/requirements-dev.txt` (pruebas/lint).
- `frontend/package.json` (dependencias y scripts).

---

## 3. Instalación en entorno de desarrollo local

### 3.1 Clonar el repositorio

```bash
git clone https://github.com/obedc295/sgaf.git
cd sgaf
```

### 3.2 Variables de entorno

Copie la plantilla y ajústela solo si lo necesita:

```bash
cp .env.example .env
```

`.env` está en `.gitignore` y **nunca** se versiona. Variables relevantes
(todas salen de `.env.example`; no hay otras):

| Variable | Defecto en `.env.example` | Qué controla |
|---|---|---|
| `POSTGRES_DB` | `sgaf` | Nombre de la base de datos. |
| `POSTGRES_USER` | `sgaf` | Usuario de PostgreSQL. |
| `POSTGRES_PASSWORD` | `sgaf_local_dev` | Contraseña (solo desarrollo). |
| `POSTGRES_PORT` | `5433` | Puerto del host expuesto para la base (5432 para no chocar). |
| `DATABASE_URL` | `postgresql+psycopg://sgaf:sgaf_local_dev@localhost:5433/sgaf` | URL SQLAlchemy de la aplicación. En `compose.yaml` el servicio `app` la **sobrescribe** hacia el host interno `postgres:5432`. |
| `SGAF_DEV_PASSWORD` | `sgaf_dev_2026` | Contraseña de los usuarios de desarrollo (`tesoreria`, `admin`) que crea `seed_dev.py`. **Solo local.** |
| `CORS_ORIGINS` | orígenes en `5173` y `5174` | Orígenes permitidos para el frontend en desarrollo. En producción queda vacío (mismo origen). |
| `ARCHIVOS_DIR` | *(comentada)* `<raíz>/archivos` | Carpeta de recibos PDF, comprobantes y documentos privados. |
| `SGAF_URL_PUBLICA` | *(comentada)* `https://sgaf-agua.duckdns.org` | Base del QR de verificación de recibos (`https://<base>/verificar/{codigo}`). Sin barra final. |
| `SGAF_DOCS` | `true` | Habilita `/docs`, `/redoc` y `/openapi.json`. **En producción debe quedar `false`.** |

Variables que **no** deben definirse en desarrollo pero existen para otros
fines: `VITE_API_TARGET` (proxy de Vite, la pone `compose.yaml`), 
`SGAF_E2E_USUARIO` / `SGAF_E2E_PASSWORD` (pruebas E2E), `SGAF_PASSWORD`
(solo `scripts/crear_usuario.py`).

### 3.3 Levantar servicios con Docker Compose

Un solo comando levanta PostgreSQL, la API (con recarga automática) y Vite (con
HMR):

```bash
docker compose up -d
docker compose ps
```

Salida esperada: `postgres` **healthy**, `app` **healthy**, `frontend`
**running**.

| URL | Qué |
|---|---|
| <http://localhost:5174> | Interfaz (Vite, con proxy `/api` → `app:8001`). |
| <http://localhost:8001/api/v1/salud> | Chequeo de vida de la API (JSON). |
| <http://localhost:8001/docs> | Swagger/OpenAPI (solo con `SGAF_DOCS=true`). |
| `localhost:5433` | PostgreSQL (solo si necesita un cliente externo). |

### 3.4 Migraciones Alembic

El servicio `app` ya ejecuta `python -m alembic upgrade head` en cada arranque
(idempotente). Si necesita aplicarlas a mano:

```bash
# Desde el contenedor
docker compose exec app python -m alembic upgrade head

# Desde el host (con .venv y .env)
cd backend && ../.venv/bin/alembic upgrade head
```

Ver el estado:

```bash
docker compose exec app python -m alembic current
docker compose exec app python -m alembic history --verbose | head -20
```

Las migraciones viven en `backend/migrations/versions/` y son versionadas y
reversibles (`downgrade`).

### 3.5 Datos iniciales (seed)

El script es **idempotente**: correrlo varias veces no duplica filas.

```bash
docker compose exec app python scripts/seed_dev.py
```

Crea:

- la junta de demostración **Guadalajara** (código `GUADALAJARA`);
- los 6 roles y los 15 permisos con su asignación inicial;
- catálogos: estados de conexión, tipos de comprobante, tipos de documento y
  conceptos (informe 6.6.1);
- correlativo de recibos, tarifa inicial (cargo fijo 100.00) y el parámetro de
  mora de la junta (2 meses);
- 12 conexiones sintéticas (para probar el paginador);
- usuarios de desarrollo `tesoreria` (rol TESORERIA) y `admin` (ADMIN_JUNTA)
  con la contraseña de `SGAF_DEV_PASSWORD`.

Acceso local:

| Usuario | Contraseña | Rol |
|---|---|---|
| `tesoreria` | valor de `SGAF_DEV_PASSWORD` (defecto `sgaf_dev_2026`) | TESORERIA |
| `admin` | valor de `SGAF_DEV_PASSWORD` | ADMIN_JUNTA |

> Las personas de demo son sintéticas y están marcadas como tales; el seed **no**
> inserta datos reales.

### 3.6 Verificar la conexión (opcional)

```bash
docker compose up -d postgres          # solo la base
.venv/bin/python backend/scripts/check_db_connection.py
```

### 3.7 Ejecutar el stack en el host (alternativa mixta)

Útil para editar con el editor local y usar `.venv` para pruebas. La base
sigue en Docker:

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
cp .env.example .env
docker compose up -d postgres

# API en el host (puerto 8001; no la levante si `app` ya corre en Docker)
cd backend && ../.venv/bin/uvicorn app.main:app --reload --port 8001

# Frontend en el host (idem: no junto al contenedor `frontend`)
cd frontend && npm ci && npm run dev
```

---

## 4. Despliegue en producción

La producción **no** usa `compose.yaml` (desarrollo), sino **`compose.prod.yaml`**
(con nombre de proyecto aislado `sgaf-prod`). No levanta Vite ni expone puertos
de PostgreSQL al exterior.

### 4.1 Arquitectura de producción

| Servicio | Imagen | Rol | Puertos públicos |
|---|---|---|---|
| `postgres` | `postgres:17-alpine` | Base de datos | ninguno (solo red interna) |
| `app` | imagen propia (`Dockerfile` multi-stage) | API + frontend estático (uvicorn en :8000) | ninguno (solo red interna) |
| `caddy` | `caddy:2-alpine` | Proxy inverso + TLS | `80` y `443` |

La imagen `app` compila el frontend (Node 22) y empaqueta backend + `dist` en
una sola imagen; FastAPI sirve la API y los estáticos del **mismo origen** (no
hay CORS ni proxy de Vite en producción). El arranque ejecuta
`alembic upgrade head` y luego uvicorn con **logs JSON** en stdout.

### 4.2 Variables de producción

```bash
cp .env.prod.example .env.prod
chmod 600 .env.prod      # permisos restrictivos
```

`.env.prod` **nunca** se versiona (`.gitignore` cubre `.env.*` excepto las
plantillas).

| Variable | Obligatoria | Notas |
|---|---|---|
| `POSTGRES_DB` | sí | Defecto `sgaf`. |
| `POSTGRES_USER` | sí | Defecto `sgaf`. |
| `POSTGRES_PASSWORD` | **sí** | Sin `$`, sin espacios, sin `#` (la interpola Docker Compose). Cambiar el valor en el archivo **no** cambia la contraseña ya creada en el volumen. |
| `SGAF_PUERTO_HTTP` | no | Defecto `80`. |
| `SGAF_PUERTO_HTTPS` | no | Defecto `443`. |
| `SGAF_URL_PUBLICA` | recomendada | Base del QR de verificación, p. ej. `https://sgaf-agua.duckdns.org`. |
| `SGAF_BACKUP_GPG_RECIPIENT` | no | Cifra los respaldos con GPG. |
| `SGAF_BACKUP_GPG_PASSPHRASE` | no | **Solo en el entorno del operador**, nunca en Git. |
| `SGAF_BACKUP_RETENCION` | no | Copias a conservar (defecto 7). |

**No definir** en producción: `SGAF_DOCS` (lo fija `compose.prod.yaml` en
`false`), `SGAF_DEV_PASSWORD`, `CORS_ORIGINS` (vacío) ni `DATABASE_URL` (la
arma `compose.prod.yaml` hacia el servicio `postgres`).

### 4.3 Compilar y levantar

```bash
docker compose --env-file .env.prod -f compose.prod.yaml build
docker compose --env-file .env.prod -f compose.prod.yaml up -d
docker compose --env-file .env.prod -f compose.prod.yaml ps
```

Verificación rápida:

```bash
curl -s http://127.0.0.1:8000/api/v1/salud        # JSON de salud
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1/docs   # debe dar 404
```

### 4.4 HTTPS automático con Caddy

`caddy/Caddyfile` viene en **modo sin dominio** (temporal), sirviendo HTTP en
el puerto 80:

```caddy
:80 {
	encode gzip
	reverse_proxy app:8000
}
```

Para activar TLS con dominio (por ejemplo `sgaf-agua.duckdns.org`):

1. Apunte el dominio (DuckDNS u otro) al IP público del servidor y abra los
   puertos **80** y **443** en el cortafuegos.
2. Edite `caddy/Caddyfile` y reemplace `:80 {` por el nombre del dominio,
   siguiendo el ejemplo del propio archivo:

   ```caddy
   sgaf-agua.duckdns.org {
       encode gzip
       reverse_proxy app:8000
   }
   ```

3. Reconstruya y levante solo Caddy:

   ```bash
   docker compose --env-file .env.prod -f compose.prod.yaml up -d caddy
   ```

4. Caddy obtiene el certificado de **Let's Encrypt** automáticamente (queda en
   el volumen `caddy_data`) y `http://` redirige a `https://`.

5. Defina `SGAF_URL_PUBLICA=https://sgaf-agua.duckdns.org` en `.env.prod` para
   que el QR de los recibos apunte al dominio correcto.

### 4.5 Primer usuario

En un servidor nuevo no hay usuarios. Cree el administrador desde el
contenedor:

```bash
docker compose --env-file .env.prod -f compose.prod.yaml exec app \
  sh -c 'SGAF_PASSWORD="…" python scripts/crear_usuario.py admin ADMIN_JUNTA'
```

- La contraseña debe tener **al menos 8 caracteres** (o se pide con `getpass`).
- A partir de ahí, los demás usuarios se crean desde la interfaz
  (**Usuarios y roles**, rol `ADMIN_JUNTA`).

### 4.6 Respaldo de PostgreSQL y archivos

Scripts en `backend/scripts/`:

| Script | Función |
|---|---|
| `backup.sh [directorio_destino]` | `pg_dump -Fc` + `archivos.tar.gz` + `manifiesto.txt` (fecha, commit y conteos). Retención de N copias (defecto 7). Cifrado GPG opcional. |
| `restaurar.sh <directorio_backup> <base_destino> [--con-archivos]` | Restaura con `--clean --if-exists`, crea la base si no existe y muestra los conteos al final. |

```bash
# Respaldo (en el servidor de producción)
SGAF_COMPOSE="docker compose --env-file .env.prod -f compose.prod.yaml" \
  ./backend/scripts/backup.sh

# Restaurar en una base de prueba
SGAF_COMPOSE="docker compose --env-file .env.prod -f compose.prod.yaml" \
  ./backend/scripts/restaurar.sh backups/sgaf-YYYYMMDD-HHMMSS sgaf_prueba --con-archivos
```

Variables útiles: `SGAF_BACKUP_RETENCION`, `SGAF_BACKUP_GPG_RECIPIENT`,
`SGAF_BACKUP_GPG_PASSPHRASE` (solo entorno del operador) y `SGAF_COMPOSE`.

Ejemplo de **cron** diario (02:30):

```cron
30 2 * * * cd /ruta/sgaf && set -a && . ./.env.prod && set +a && \
  SGAF_COMPOSE="docker compose --env-file .env.prod -f compose.prod.yaml" \
  SGAF_BACKUP_RETENCION=14 \
  ./backend/scripts/backup.sh >> /var/log/sgaf-backup.log 2>&1
```

Copie además `backups/` a un **segundo lugar** (disco externo o
almacenamiento cifrado): un respaldo en el mismo servidor no protege contra robo
o pérdida total de la máquina. **Ejercite una restauración de prueba** antes de
confiar en el respaldo.

### 4.7 Actualización

1. Avisar la ventana de mantenimiento.
2. Respaldo completo y copia fuera del servidor.
3. `git pull` a la revisión aprobada.
4. Reconstruir y levantar (el arranque aplica las migraciones):

   ```bash
   docker compose --env-file .env.prod -f compose.prod.yaml build
   docker compose --env-file .env.prod -f compose.prod.yaml up -d
   ```

5. Verificar: `/api/v1/salud`, login, una pantalla con datos y logs sin errores.
6. Si algo falla, el respaldo del paso 2 es el punto de retorno.

> **No** edite la base de producción a mano ni aplique migraciones fuera del
> arranque del contenedor sin registrar la decisión.

---

## 5. Pruebas y calidad de código

### 5.1 Backend

Todo desde `backend/` con el `.venv` instalado
(`.venv/bin/pip install -r backend/requirements-dev.txt`) y PostgreSQL en
`localhost:5433`:

```bash
cd backend

../.venv/bin/ruff format --check .            # formato
../.venv/bin/ruff check .                     # lint
../.venv/bin/mypy app scripts tests migrations/env.py   # tipos
../.venv/bin/pytest                           # pruebas
```

- `pytest` crea **desde cero** la base de prueba `sgaf_pytest` (aplica las
  migraciones con `upgrade head` y la siembra con datos mínimos); no toca la
  base de desarrollo.
- Para rehacer la base de pruebas manualmente, elimine `sgaf_pytest` y vuelva a
  correr `pytest`:

  ```bash
  docker compose exec postgres psql -U sgaf -d postgres -c 'DROP DATABASE IF EXISTS sgaf_pytest;'
  cd backend && ../.venv/bin/pytest
  ```

- Archivos de configuración: `backend/pyproject.toml` (ruff, mypy, pytest).

### 5.2 Frontend

Desde `frontend/`:

```bash
cd frontend
npm ci                # instalar dependencias (una vez)
npm run lint          # oxlint
npm run typecheck     # tsc --noEmit
npm run test          # vitest (unitarias)
npm run build         # typecheck + build de producción (dist/)
```

### 5.3 Pruebas end-to-end (Playwright)

```bash
cd frontend
npm run e2e
```

- `playwright.config.ts` levanta Vite (`:5174`) y uvicorn (`:8001`) si no
  están corriendo, y los **reutiliza** si ya lo están.
- Requiere la base con migraciones **y seed** aplicados
  (`docker compose up -d` + `docker compose exec app python scripts/seed_dev.py`),
  o el equivalente en el host.
- Usuario E2E: `tesoreria` con la contraseña de `SGAF_DEV_PASSWORD`
  (sobreescribible con `SGAF_E2E_USUARIO` / `SGAF_E2E_PASSWORD`).
- Cobren: login, navegación, abonados, cobros, mora, egresos/cierres,
  documentos, informes, accesibilidad (`@axe-core/playwright`) y responsive.

### 5.4 Integración continua

`.github/workflows/ci.yml` ejecuta en cada push/PR a `main` y `develop`:

| Job | Qué verifica |
|---|---|
| **backend** | `ruff format --check`, `ruff check`, `mypy` y `pytest` contra PostgreSQL 17. |
| **frontend** | `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`. |
| **e2e** | Playwright completo (depende de los dos anteriores). |
| **docker** | Valida `compose.prod.yaml`, construye la imagen multi-stage y hace un *smoke test* (documentación de API deshabilitada, frontend compilado presente). |

`.github/workflows/seguridad.yml` verifica que no haya archivos privados
rastreados y audita dependencias (`pip-audit`, `npm audit`).

---

## 6. Mantenimiento y solución de problemas

### 6.1 Ver logs

```bash
# Desarrollo
docker compose logs -f app           # API (JSON por línea)
docker compose logs -f frontend      # Vite
docker compose logs --tail 200 app

# Producción
docker compose --env-file .env.prod -f compose.prod.yaml logs --tail 200 app
docker compose --env-file .env.prod -f compose.prod.yaml logs --since 24h caddy
```

### 6.2 Errores de migraciones

| Síntoma | Causa probable | Solución |
|---|---|---|
| `alembic upgrade head` falla con "relation already exists" | Una migración se aplicó a medias o se editó después de correr | Revisar `alembic current`; si no coincide con `head`, corregir la migración o restaurar el respaldo. **No** corregir la base a mano sin registrar la decisión. |
| `alembic upgrade head` falla con "column ... does not exist" | Código más nuevo que la base | Ejecutar de nuevo `alembic upgrade head`; si persiste, revisar el orden de las migraciones en `backend/migrations/versions/`. |
| Error al arrancar `app` en Docker | Falta `DATABASE_URL` o la base no está sana | `docker compose ps` (esperar `healthy`), luego `docker compose logs app`. |
| Migración nueva no se refleja | Se olvidó reconstruir | `docker compose up -d --build app`. |

Recuerda: en producción las migraciones corren **solas** al arrancar el
contenedor (`python -m alembic upgrade head && uvicorn …`).

### 6.3 Puerto ocupado

| Puerto | Uso | Mensaje típico | Solución |
|---|---|---|---|
| `5433` | PostgreSQL | `address already in use` | Matar el proceso que lo usa o cambiar `POSTGRES_PORT` en `.env`. |
| `8001` | API (desarrollo) | `address already in use` | `docker compose down` si otro `app` corre, o no levantar uvicorn del host junto al contenedor. |
| `5174` | Vite | `Port 5174 is already in use` | `docker compose down` o cerrar el otro servidor Vite. |
| `8000` | API (producción, interna) | — | En desarrollo **no** se usa a propósito (colisión con otro proyecto). |
| `80`/`443` | Caddy | `bind: permission denied` | En Linux, el puerto 80/443 requiere privilegios o `CAP_NET_BIND_SERVICE`; revisar el cortafuegos. |

### 6.4 `502 Bad Gateway`

Caddy responde 502 cuando el servicio `app` no responde. Causas habituales:

1. **Error de sintaxis en el backend**: el proceso murió al importar un módulo.
   Revise: `docker compose --env-file .env.prod -f compose.prod.yaml logs app`.
2. **Recarga/reinicio en curso** (uvicorn `--reload` en desarrollo): espere 1–2
   segundos y recargue.
3. **Contenedor caído o en loop de reinicios**:
   `docker compose … ps` — busque `(restarting)` y revise los logs.
4. **Puerto/mal proxy**: confirme que `reverse_proxy app:8000` del `Caddyfile`
   coincide con el puerto real de uvicorn.
5. **Base de datos no sana**: `docker compose … ps` en `postgres`; si está
   `unhealthy`, revise `docker compose logs postgres`.

### 6.5 Reset de la base de pruebas

```bash
docker compose exec postgres psql -U sgaf -d postgres \
  -c 'DROP DATABASE IF EXISTS sgaf_pytest;'
cd backend && ../.venv/bin/pytest
```

`pytest` la vuelve a crear desde cero con las migraciones y datos mínimos.

Para **reiniciar todo el entorno de desarrollo** (borra los datos):

```bash
docker compose down -v      # destruye el volumen pgdata
docker compose up -d
docker compose exec app python scripts/seed_dev.py
```

> `docker compose down -v` **borra los datos de desarrollo**. Nunca lo ejecute
> en producción ni sin respaldo.

### 6.6 Problemas frecuentes

| Problema | Qué revisar |
|---|---|
| No carga la página | `docker compose ps`; esperar 2 minutos; revisar logs de `caddy` y `app`. |
| `SGAF_DOCS` activado en producción | Debe ser `false`; `/docs` debe responder 404. |
| El QR apunta a un dominio equivocado | `SGAF_URL_PUBLICA` en `.env.prod` (sin barra final) y reiniciar `app`. |
| Los archivos no se guardan | `ARCHIVOS_DIR` y permisos del volumen `archivos`. |
| CORS rechazado en desarrollo | `CORS_ORIGINS` debe incluir `http://localhost:5174`. |
| `npm ci` falla | Versión de Node 22; borrar `node_modules` y reintentar. |
| Playwright no encuentra el navegador | `npx playwright install --with-deps chromium`. |
| Contraseña de producción con `$` o espacios | Prohibido en `POSTGRES_PASSWORD`; la interpola Compose. |

### 6.7 Checklist de despliegue (resumen)

- [ ] Docker y `docker compose version` responden.
- [ ] Puertos 80/443 abiertos; dominio apuntando al servidor (si aplica).
- [ ] `.env.prod` creado, completado y con `chmod 600`.
- [ ] `docker compose --env-file .env.prod -f compose.prod.yaml build` sin errores.
- [ ] `up -d` levanta `postgres`, `app` y `caddy` healthy/running.
- [ ] `GET /api/v1/salud` responde JSON.
- [ ] `GET /docs` responde **404**.
- [ ] TLS activo (si hay dominio) y `http://` redirige a `https://`.
- [ ] Primer usuario `ADMIN_JUNTA` creado.
- [ ] Primer respaldo ejecutado y **restauración de prueba** realizada.
- [ ] Tarea de respaldo automática (cron) configurada.

---

## 7. Estructura del repositorio

```text
├── compose.yaml              # Desarrollo local (postgres + app + Vite)
├── compose.prod.yaml         # Producción (postgres + app + Caddy)
├── Dockerfile                # Imagen multi-stage de producción
├── .env.example              # Plantilla de variables (desarrollo)
├── .env.prod.example         # Plantilla de variables (producción)
├── backend/
│   ├── app/
│   │   ├── api/v1/           # Rutas: auth, padron, cobros, mora, contabilidad…
│   │   ├── core/             # Configuración, seguridad, sesiones, almacenamiento
│   │   ├── models/           # Modelos SQLAlchemy
│   │   ├── schemas/          # Contratos Pydantic
│   │   └── services/         # Reglas de negocio
│   ├── migrations/           # Migraciones versionadas (Alembic)
│   ├── scripts/              # seed_dev, crear_usuario, backup.sh, restaurar.sh
│   └── tests/                # pytest
├── frontend/
│   ├── src/features/         # Módulos de la interfaz
│   ├── tests/                # vitest
│   ├── e2e/                  # Playwright
│   └── playwright.config.ts
├── manuales/                 # MANUAL_USUARIO.md · MANUAL_INSTALACION.md
├── caddy/                    # Caddyfile
├── archivos/                 # Archivos privados (no versionado)
└── backups/                  # Respaldos (no versionado)
```

---

## 8. Comandos de referencia

### Desarrollo

| Comando | Para qué |
|---|---|
| `cp .env.example .env` | Configurar variables (una vez). |
| `docker compose up -d` | Stack completo de desarrollo. |
| `docker compose ps` | Estado de los servicios. |
| `docker compose down` | Detener (conserva datos). |
| `docker compose down -v` | Detener y **borrar** datos. |
| `docker compose logs -f app` | Logs de la API. |
| `docker compose exec app python scripts/seed_dev.py` | Semillas idempotentes. |
| `docker compose exec app python -m alembic upgrade head` | Migraciones a mano. |
| `docker compose restart app` | Reiniciar la API. |
| `docker compose up -d --build app` | Reconstruir si cambió `requirements.txt`. |

### Calidad

| Comando | Para qué |
|---|---|
| `cd backend && ../.venv/bin/ruff format --check .` | Formato (backend). |
| `cd backend && ../.venv/bin/ruff check .` | Lint (backend). |
| `cd backend && ../.venv/bin/mypy app scripts tests migrations/env.py` | Tipos (backend). |
| `cd backend && ../.venv/bin/pytest` | Pruebas (backend). |
| `cd frontend && npm run lint` | Lint (frontend). |
| `cd frontend && npm run typecheck` | Tipos (frontend). |
| `cd frontend && npm run test` | Unitarias (frontend). |
| `cd frontend && npm run build` | Build de producción. |
| `cd frontend && npm run e2e` | Pruebas E2E. |

### Producción

| Comando | Para qué |
|---|---|
| `docker compose --env-file .env.prod -f compose.prod.yaml build` | Compilar. |
| `docker compose --env-file .env.prod -f compose.prod.yaml up -d` | Levantar. |
| `docker compose --env-file .env.prod -f compose.prod.yaml ps` | Estado. |
| `docker compose --env-file .env.prod -f compose.prod.yaml logs --tail 200 app` | Logs. |
| `./backend/scripts/backup.sh` | Respaldo. |
| `./backend/scripts/restaurar.sh <dir> <base> --con-archivos` | Restauración. |

---

## 9. Decisiones y límites conocidos

- **No se activan servicios con costo** (pago en línea, WhatsApp oficial, SMS,
  almacenamiento S3) sin decisión registrada de la junta.
- **No hay recuperación de contraseñas por correo**: se restablece desde la
  administración.
- El límite de intentos de login (5 en 15 minutos) vive **en memoria** del
  proceso: si se escala a varios workers, debe migrarse a base de datos o Redis.
- La sesión dura **12 horas**; el token se envía como
  `Authorization: Bearer …` y la junta activa se guarda **en el servidor** (un
  header `X-Junta-Id` del navegador se ignora).
- Los montos se manejan con `Decimal`; los saldos y la mora se **calculan** con
  consultas, nunca se almacenan como datos derivados.
- Nunca se borran movimientos financieros: se **anulan** con usuario, fecha y
  motivo.
