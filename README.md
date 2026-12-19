# Sistema de Gestión Administrativa y Financiera (SGAF)

Sistema modular orientado a la gestión administrativa, operativa y financiera para **Juntas Administradoras de Agua Potable**. 

La primera instalación y caso de estudio principal está diseñado para la **Junta Administradora de Agua Potable Aldea Guadalajara** (Morocelí, El Paraíso, Honduras), con arquitectura preparada para soportar múltiples juntas administradoras (multi-tenant) desde su concepción.

---

## Características Principales

- **Multi-Junta (Multi-Tenant):** Aislamiento estricto de datos y operaciones por junta directamente en la capa de aplicación y base de datos.
- **Gestión de Abonados y Conexiones:** Control de titulares, personas, ubicaciones jerárquicas y estados de servicio (pegues).
- **Tarifas y Recaudación:** Emisión de cargos mensuales, procesamiento de cobros (con validación estricta de pagos completos, sin parcialidades) y generación de recibos en PDF.
- **Control de Mora:** Seguimiento automatizado de estados de cuenta y morosidad sin almacenar datos derivados inconsistentes.
- **Egresos y Contabilidad:** Registro de gastos, comprobantes y reportes financieros básicos.
- **Interfaz Moderna y Adaptable (PWA):** Aplicación web responsiva optimizada para equipos de escritorio y dispositivos móviles.

---

## Arquitectura y Stack Tecnológico

El sistema se estructura como un **monolito modular** en capas bien definidas:

- **Backend:** 
  - Python 3.14+
  - FastAPI / Starlette
  - SQLAlchemy 2 (ORM declarativo)
  - Alembic (Migraciones de base de datos)
  - Pydantic 2 (Validación robusta, manejo estricto de montos monetarios con tipos `Decimal`)
  - PostgreSQL & Psycopg 3
  - Pytest (Pruebas unitarias e integración)
- **Frontend:**
  - React 19
  - TypeScript & Vite
  - Tailwind CSS
  - TanStack Query
  - Vitest & Playwright (Pruebas E2E y unitarias)

---

## Estructura del Repositorio

```text
├── backend/                  # API REST modular en FastAPI
│   ├── app/
│   │   ├── api/              # Endpoints y rutas
│   │   ├── core/             # Configuración y seguridad
│   │   └── modules/          # Módulos de dominio (identity, billing, income, etc.)
│   ├── migrations/           # Migraciones versionadas con Alembic
│   └── tests/                # Pruebas de backend
├── frontend/                 # Interfaz de usuario React / PWA
│   ├── src/                  # Componentes, vistas y lógica de cliente
│   ├── tests/                # Pruebas unitarias (Vitest)
│   └── e2e/                  # Pruebas end-to-end (Playwright)
├── docs/                     # Documentación técnica, arquitectura y reglas de negocio
└── archivos/                 # Almacenamiento local de recibos y documentos adjuntos
```

---

## Documentación Técnica

Toda la documentación del proyecto se encuentra en el directorio [docs/](docs/):

- [`PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) — Alcance, contexto y prioridades.
- [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Arquitectura y diseño modular.
- [`BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — Reglas operativas y financieras.
- [`ROLES_AND_PERMISSIONS.md`](docs/ROLES_AND_PERMISSIONS.md) — Matriz de permisos y roles por junta.
- [`DATABASE.md`](docs/DATABASE.md) — Esquema de datos y estrategia multi-junta.
- [`SECURITY.md`](docs/SECURITY.md) y [`TESTING.md`](docs/TESTING.md) — Controles de seguridad y estrategia de pruebas.
- [`DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Guía de despliegue y operación.
- [`CHANGELOG.md`](docs/CHANGELOG.md) — Historial de versiones y cambios.

---

## Puesta en Marcha (Desarrollo)

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/tu-usuario/sgaf.git
   cd sgaf
   ```

2. **Configurar el Backend:**
   ```bash
   cd backend
   python -m venv venv
   source venv/bin/activate  # En Windows: venv\Scripts\activate
   pip install -r requirements.txt
   ```

3. **Configurar variables de entorno:**
   Copiar `.env.example` a `.env` y ajustar las credenciales de PostgreSQL.

4. **Ejecutar migraciones y servidor de desarrollo:**
   ```bash
   alembic upgrade head
   uvicorn app.main:app --reload
   ```

5. **Configurar y ejecutar el Frontend:**
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```

---

## Licencia

Este proyecto se distribuye bajo los términos especificados en la licencia del repositorio.
