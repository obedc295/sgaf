# Sistema de Gestión Administrativa y Financiera — Junta de Agua Guadalajara

Paquete inicial de gobierno del proyecto, arquitectura, reglas del negocio y prompts de implementación por fases.

## Cómo utilizarlo

1. Copia esta carpeta al repositorio del proyecto.
2. Conserva el informe académico original en `docs/source/INFORME_PROYECTO_IS702.md` (no lo reemplaces por este resumen).
3. Inicia un agente de programación desde la raíz del repositorio y pídele leer `AGENTS.md` completo antes de modificar archivos.
4. Ejecuta los prompts de `prompts/` en orden. No saltes fases sin registrar explícitamente por qué.
5. Tras cada fase, revisa el resumen, los cambios, las pruebas y las decisiones pendientes antes de continuar.

## Contenido

- `AGENTS.md`: contrato obligatorio para el agente.
- `docs/PROJECT_CONTEXT.md`: contexto, alcance y prioridades.
- `docs/ARCHITECTURE.md`: arquitectura y stack propuesto.
- `docs/DATABASE.md`: estrategia de datos, multi-junta y migraciones.
- `docs/BUSINESS_RULES.md`: reglas operativas y financieras.
- `docs/ROLES_AND_PERMISSIONS.md`: roles, permisos y aislamiento por junta.
- `docs/UI_UX_GUIDELINES.md`: criterios de interfaz.
- `docs/SECURITY.md`: controles de seguridad.
- `docs/TESTING.md`: estrategia de pruebas y criterios de aceptación.
- `docs/DEPLOYMENT.md`: despliegue portable y operación.
- `docs/ROADMAP.md`: alcance por etapas y ampliaciones.
- `docs/DECISIONS.md`: decisiones confirmadas y puntos que requieren validación.
- `docs/CHANGELOG.md`: registro de cambios.
- `prompts/PHASE_00...13.md`: prompts listos para ejecutar.

## Fuente de verdad y discrepancias

El informe `INFORME PROYECTO IS702(1).md` es la fuente de requisitos levantados y del diseño académico. Este paquete agrega decisiones posteriores confirmadas en conversación, en especial:
- todos los miembros autorizados de la junta pueden usar el sistema según su rol;
- tesorería es el usuario operativo principal y prioridad de diseño;
- no se aceptan pagos parciales;
- se incorpora multi-junta desde la primera versión, aunque inicialmente exista una sola junta;
- `lugares` será jerárquica y recursiva;
- no se implementan ahora portal público de abonados, bot de WhatsApp, GIS completo ni microservicios.

Cuando haya contradicción, no la resuelvas silenciosamente: consulta `docs/DECISIONS.md`, documenta la discrepancia y solicita confirmación si cambia dinero, permisos, integridad o alcance.
