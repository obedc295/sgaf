# Manual de Usuario — SGAF

**Sistema de Gestión Administrativa y Financiera para Juntas de Agua Potable**

Este manual está escrito para la **Junta Administradora de Agua Potable** que
usa el sistema en el día a día. No requiere conocer computación ni programación.
Si necesita instalar el sistema o mantener el servidor, consulte
[`MANUAL_INSTALACION.md`](MANUAL_INSTALACION.md).

---

## 1. Introducción y propósito del sistema

**SGAF** es el sistema con el que la junta registra a sus abonados, cobra las
mensualidades, emite recibos, controla la mora, registra los gastos con su
comprobante y produce los informes financieros.

La primera instalación es para la **Junta Administradora de Agua Potable Aldea
Guadalajara** (Morocelí, El Paraíso, Honduras), pero el sistema está diseñado
para varias juntas: cada junta tiene sus propios datos y **ninguna junta puede
ver la información de otra**.

### Principios que siempre se cumplen

| Principio | Qué significa para usted |
|---|---|
| **Nada se borra** | Un cobro o un gasto equivocado no se elimina: se **anula** con usuario, fecha y motivo. El registro queda ahí, marcado como anulado. |
| **Sin pagos parciales** | Un mes se paga completo. No se admite "pagar la mitad". |
| **Todo queda firmado** | Quién cobró, quién anuló, quién cerró el mes: todo queda registrado con fecha y motivo. |
| **El saldo se calcula** | Los saldos y la mora se calculan en el momento desde los movimientos; no son números guardados que se puedan desincronizar. |
| **Cada mes a su tiempo** | Los cobros y egresos se registran en el mes al que pertenecen por su fecha. |

---

## 2. Roles y permisos

Cada usuario de la junta tiene un **rol**. El rol decide qué secciones del menú
aparecen y qué puede hacer. La lista que sigue es la configuración inicial del
sistema; la administración puede ajustar permisos por rol.

| Rol | Puede, en general |
|---|---|
| **ADMIN_JUNTA** | Todo: administrar usuarios, roles, configuración, catálogos, importar el padrón y todas las operaciones del sistema. |
| **TESORERIA** | Abonados y conexiones, tarifas, cobrar, anular ingresos, egresos, estado de cuenta, cierres, informes y documentos. **No** gestiona usuarios ni importa datos. |
| **FISCALIA** | Consulta: abonados, estado de cuenta, informes (con descarga) y documentos. **No** cobra ni registra egresos. |
| **PRESIDENCIA** | Consulta general: abonados, estado de cuenta e informes con descarga. |
| **SECRETARIA** | Documentos de la junta y consulta de abonados e informes. |
| **LECTURA** | Consulta limitada: abonados, estado de cuenta e informes. |

### Detalle de permisos por rol

| Permiso | ADMIN_JUNTA | TESORERIA | FISCALIA | PRESIDENCIA | SECRETARIA | LECTURA |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Ver abonados y conexiones | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Crear/editar datos maestros | ✅ | ✅ | — | — | — | — |
| Gestionar titularidades y cortes | ✅ | ✅ | — | — | — | — |
| Administrar tarifas | ✅ | ✅ | — | — | — | — |
| Registrar cobros y emitir recibos | ✅ | ✅ | — | — | — | — |
| Anular ingresos/recibos | ✅ | ✅ | — | — | — | — |
| Registrar/anular egresos | ✅ | ✅ | — | — | — | — |
| Ver estado de cuenta y mora | ✅ | ✅ | ✅ | ✅ | — | ✅ |
| Ver informes | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Exportar informes (PDF/CSV) | ✅ | ✅ | ✅ | ✅ | — | — |
| Gestionar cierres y conciliaciones | ✅ | ✅ | — | — | — | — |
| Gestionar documentos | ✅ | ✅ | ✅ | — | ✅ | — |
| Gestionar usuarios, membresías y roles | ✅ | — | — | — | — | — |
| Cambiar configuración de la junta | ✅ | — | — | — | — | — |
| Importar datos | ✅ | — | — | — | — | — |

> La interfaz **oculta** lo que su rol no puede hacer, pero el servidor siempre
> vuelve a comprobar el permiso: si alguien intenta una acción no permitida, el
> sistema la rechaza aunque se escriba la dirección a mano.

---

## 3. Acceso al sistema

### 3.1 Iniciar sesión

1. Abra la dirección que le entregó el técnico (por ejemplo
   `https://…` o, en la red local, `http://…`).
2. Escriba su **usuario** y su **contraseña**.
3. Pulse **Ingresar**.

Situaciones frecuentes:

- **Contraseña temporal**: si le entregaron una contraseña temporal, el sistema
   le pedirá cambiarla antes de dejarle usar el sistema.
- **Varias juntas**: si su usuario pertenece a más de una junta, aparece la
   pantalla **Seleccione su junta**. Elija la que va a usar. También puede
   cambiar de junta después con el botón **Cambiar junta** del encabezado.
- **Contraseña olvidada**: no hay recuperación automática por correo. Un
   administrador (rol `ADMIN_JUNTA`) la restablece desde **Usuarios y roles**.
- **Cuenta bloqueada**: tras 5 intentos fallidos la cuenta se bloquea 15
   minutos y el sistema se lo avisa. No es un error del sistema.

La sesión permanece activa 12 horas; después vuelve a pedirle el ingreso. También
puede salir en cualquier momento.

### 3.2 Navegación

- **En computadora (escritorio):** el menú lateral está siempre visible a la
  izquierda. Las secciones que su rol no tiene no aparecen.
- **En celular (móvil):** toque el botón de **menú** (tres líneas) en la parte
  superior para abrir el cajón lateral. Al tocar una sección, el cajón se cierra
  solo.

### 3.3 Encabezado

| Elemento | Qué hace |
|---|---|
| Nombre de la junta + código + rol | Confirma en qué junta está trabajando y con qué rol. |
| Su nombre de usuario | Abre **Mi perfil** (datos de su cuenta y cambio de contraseña). |
| **Cambiar junta** | Solo aparece si tiene más de una junta. |
| **Cerrar sesión** | Cierra la sesión inmediatamente. |

### 3.4 Mi perfil

En **Mi perfil** puede consultar su usuario, la junta y el rol que tiene, y
cambiar su propia contraseña (necesita la contraseña actual).

---

## 4. Guía por secciones del menú

El menú lateral contiene, en este orden:

1. **Inicio**
2. **Abonados y conexiones**
3. **Cobros y recibos**
4. **Mora y estado de cuenta**
5. **Egresos**
6. **Contabilidad y cierres**
7. **Informes y exportaciones**
8. *(abajo)* **Documentos**
9. *(abajo)* **Usuarios y roles** — solo para `ADMIN_JUNTA`

---

### 4.1 Inicio

**Qué es:** el tablero del mes en curso. Es la pantalla que aparece al entrar.

**Qué ve:**

- Saludo con su usuario y la fecha larga.
- Botón **Cobrar mensualidad** (si su rol puede cobrar).
- **Saldo del mes**: saldo inicial, ingresos, egresos y saldo final del período.
- **Indicadores**: ingresos del período, egresos del período, deuda total y
  cantidad de conexiones al día.
- **Movimientos del período**: la lista de ingresos y egresos, con enlace
  **Ver control** que lleva a Contabilidad.
- **Estado de abonados**: conexiones activas, al día, morosas, cortadas y
  deuda total.
- Aviso si **falta el saldo inicial**: el sistema le invita a registrarlo en
  **Contabilidad y cierres** para poder ver el saldo y cerrar el mes.

> Los indicadores financieros requieren el permiso *ver informes*. Si su rol no
> lo tiene, la pantalla lo explica en lugar de fallar.

---

### 4.2 Abonados y conexiones

**Qué es:** el padrón de la junta: quién es el abonado, dónde vive y en qué
estado está su conexión.

#### Buscar

- Cuadro **"Buscar por nombre, identidad o clave"** (la clave tiene la forma
  `A-00001`).
- Botón **Filtros** para afinar por:
  - **Estado**: Activas / Inactivas / Todos.
  - **Lugar**: sector, barrio o comunidad.
  - **Sin personas registradas**.
  - **Con corte abierto**.
- **Limpiar filtros** borra todo lo elegido.

#### Dar de alta un abonado (en un solo paso)

1. Pulse **Nuevo abonado**.
2. Complete el formulario: **Persona** (nombre completo, identidad opcional,
   teléfono), **conexión** (número de personas, costo de conexión, fecha de
   instalación y lugar — puede elegir uno existente o crear uno nuevo) y
   **titular**.
3. Pulse **Guardar**. El sistema crea persona, conexión y titularidad en una
   sola operación.

Si el sistema detecta una persona parecida, le avisa y le ofrece **"Continuar
igualmente (registrar como duplicado)"**. Úselo solo si de verdad es otra
persona.

#### Ficha del abonado

Al abrir un resultado aparece la ficha con:

- **Datos personales** con el botón **Editar datos personales**.
- **Conexiones** de esa persona; cada una abre la ficha de la conexión.

#### Ficha de la conexión

- Saldo de la conexión y **titular vigente**, con botón **Cambiar titular**.
- **Editar conexión** (personas, lugar, estado).
- Historial de **titularidades**.
- **Cortes**: registrar un corte y la **reconexión** correspondiente (con fecha
  y motivo). Se ve el corte abierto o la fecha de reconexión.
- **Tareas de reconexión**: pagos en especie que reducen el saldo de la
  conexión.
- **Regularizaciones históricas**: registros de pagos hechos fuera del sistema;
  se pueden anular con motivo (mínimo 10 caracteres).

> Quien solo consulta (fiscalía, presidencia, lectura) ve la información pero no
> los botones de cambio, corte o regularización.

---

### 4.3 Cobros y recibos

**Qué es:** la sección de trabajo diario de tesorería. Tiene **tres pestañas**:
**Cobrar**, **Recibos** y **Mensualidades**.

#### Pestaña «Cobrar»

1. Busque la conexión por **nombre, identidad o clave**.
2. En los resultados, pulse **Cobrar** en la conexión deseada (la lista pagina
   de 10 en 10).
3. En la pantalla de cobro verá:
   - saldo de la conexión, **titular**, número de personas, **último pago** y
     la **tarifa** vigente (cargo fijo + valor por persona);
   - los **meses pendientes**, uno por uno, con su monto;
   - si no debe meses, el sistema lo indica y le sugiere generar el período.
4. **Seleccione los meses** que va a pagar (marcando las casillas) o abra
   **"+ Pagar meses adelantados"** e indique la cantidad de meses por adelantado
   (máximo 60).
5. Escriba **"Quién paga"** (obligatorio) y la **fecha** del pago.
6. Pulse **Calcular total**: el servidor recalcula el total (no se envía un monto
   inventado por el navegador).
7. Pulse **Cobrar …** para confirmar. Se genera el recibo con su número
   automático.
8. En el resultado aparece el detalle del cobro, el **pagador**, el titular y el
   botón para **descargar el recibo en PDF**.

También desde esta sección se registran:

- **Cobro de conexión o reconexión** por el saldo exacto.
- **Pago en especie (tareas)**: reduce el saldo sin generar ingreso ni recibo.

#### Pestaña «Recibos»

- Búsqueda por **número, pagador, abonado o concepto**.
- Listado con fecha, número, pagador, concepto y monto.
- Acciones por recibo:
  - **Generar PDF** / descarga del recibo.
  - **Anular** (permiso *anular ingresos*): exige un **motivo**. El recibo no
    se borra: queda marcado como anulado con usuario, fecha y motivo, y las
    mensualidades quedan libres para volver a cobrarse.

Cada recibo nuevo lleva un **código de verificación y un QR**: cualquiera puede
consultar su validez en la dirección pública `/verificar/{código}` sin iniciar
sesión. La consulta solo muestra estado, número, fecha, monto, concepto,
mensualidades, pagador y titular.

#### Pestaña «Mensualidades»

Genera el cobro del período para toda la junta:

1. Elija **año**, **mes** y **día de vencimiento**.
2. Pulse **Generar período** (primero verá una vista previa).
3. Solo se pueden generar meses **hasta el mes actual**; nunca futuros.

En esta pestaña también se administran las **tarifas** (cargo fijo y valor por
persona), con el botón de tarifas. Al crear una tarifa nueva, la anterior deja
de estar vigente.

---

### 4.4 Mora y estado de cuenta

**Qué es:** quién debe, cuánto debe y desde cuándo.

#### Listado de mora (`/mora`)

- Cabecera con el **umbral de mora**: "Moroso desde *N* meses vencidos ·
  período actual: …". El umbral es un parámetro de la junta (2 meses por
  defecto).
- **Buscar conexión** por nombre, identidad o clave.
- Filtros de **estado**: Morosos / Al día (con deuda) / Cortadas / Todos con
  deuda; y **lugar**.
- Columnas con **meses vencidos**, **monto adeudado** y estado.
- Exportación **Morosos (CSV)** con el permiso *exportar informes*.

#### Estado de cuenta de una conexión (`/mora/estado/{conexión}`)

- **Resumen**: deuda total de todos los años, meses vencidos, umbral y costo de
  conexión.
- **Cuadrícula de los 12 meses** del año elegido: cada mes muestra su estado
  (pagado, pendiente, moroso, cortado).
- **Titulares**, **tareas** (pagos en especie) y **cortes** con sus motivos.
- El saldo y la mora se calculan en el momento; no hay cifras guardadas que se
  desactualicen.

#### Anulación de ingresos (desde Cobros → Recibos)

La anulación vive en **Cobros y recibos → pestaña Recibos → Anular**:

1. Pulse **Anular** en el recibo.
2. Escriba el **motivo** (mínimo 3 caracteres).
3. Confirme. El ingreso queda **conservado y marcado como anulado** con su
   usuario, fecha y motivo; las mensualidades vuelven a quedar pendientes.

**Nunca se borra el recibo ni el ingreso.**

---

### 4.5 Egresos

**Qué es:** los gastos de la junta con su comprobante obligatorio.

#### Buscar y consultar

- Búsqueda por **proveedor**.
- Filtros: **fecha desde / hasta** y **tipo de gasto**.
- Tarjetas de **totales**: total vigente, total anulado y desglose **por tipo de
  gasto** (vigentes).
- Listado con fecha, tipo de gasto, monto, beneficiario, comprobante y archivo.

#### Registrar un egreso

1. Pulse **Nuevo egreso**.
2. Complete: **Tipo de gasto** (obligatorio), **monto**, **fecha**,
   **beneficiario** y **descripción**.
3. En **Comprobante de respaldo** (obligatorio) elija:
   - **Usar un comprobante existente** (búsqueda por proveedor o número), o
   - **Crear uno nuevo**: tipo de comprobante (FACTURA, RECIBO_INTERNO u
     OTRO_COMPROBANTE), fecha, número y proveedor.
4. Adjunte el **archivo** del comprobante: JPG, PNG, WEBP o PDF de hasta 5 MB.
5. Pulse **Guardar**.

El sistema no deja guardar un egreso sin comprobante.

#### Anular un egreso

1. Pulse **Anular** en el egreso.
2. Escriba el **motivo** (mínimo 3 caracteres).
3. Confirme. El egreso queda **conservado y marcado como anulado** con usuario,
   fecha y motivo; el saldo del mes se recalcula automáticamente.

Con el permiso correspondiente también se puede pulsar **Ver comprobante** para
descargar el archivo adjunto.

---

### 4.6 Contabilidad y cierres

**Qué es:** el control mensual de la junta: saldo inicial, ingresos, egresos,
saldo final y el cierre de cada mes.

Esta es la sección más delicada. Léala completa antes de cerrar un mes.

#### 4.6.1 Configurar el mes de inicio contable y el saldo inicial

La contabilidad de la junta empieza en un mes que **usted elige** (por ejemplo,
enero del año en que se adopta el sistema).

1. Abra **Contabilidad y cierres**.
2. Elija el **año** y pulse el **mes** en que quiere empezar.
3. Aparecerá el recuadro **"Iniciar contabilidad en este mes"** con el mensaje:
   *"Al guardar el saldo inicial, {mes} quedará fijado como el primer mes
   contable de la junta. Los meses anteriores se marcarán como previos al
   inicio."*
4. Escriba el **Saldo inicial del período** (lo que había en caja el día
   anterior; si no había nada, `0.00`).
5. Pulse **Iniciar aquí y guardar saldo**.

Notas importantes:

- El saldo inicial **solo puede registrarse en el mes de inicio contable**.
- Sin ese saldo no se puede cerrar el mes ni mostrar el saldo final.
- La configuración queda registrada en auditoría con su usuario y fecha.

#### 4.6.2 Editar el saldo inicial / cambiar el mes de inicio

**Mientras el primer mes siga ABIERTO y no exista ningún mes cerrado:**

- En el control del mes de inicio aparece el enlace **Editar saldo inicial**.
  Se corrige el monto y se guarda; queda registrado en auditoría con el valor
  anterior y el nuevo.
- En **"Estado de los meses"** aparece el enlace **Cambiar mes de inicio**. El
  diálogo pide el nuevo **año**, el nuevo **mes** y el **saldo inicial** del
  nuevo mes. Al confirmar:
  - los meses anteriores al nuevo inicio pasan a marcarse como
    **"Previo al inicio"**;
  - se limpia el saldo inicial del borrador anterior;
  - el nuevo mes queda fijado como inicio contable.

**Una vez que exista al menos un mes CERRADO:** el inicio contable y el saldo
inicial quedan **inmutables**. El sistema responde con un error si se intenta
cambiarlos. La única vía de corrección es **reabrir** los meses (ver 4.6.5).

#### 4.6.3 Estados de los meses

Arriba del control aparecen las 12 tarjetas del año, cada una con su etiqueta:

| Etiqueta | Significado |
|---|---|
| **Previo al inicio** (gris) | Mes anterior al inicio contable. **No requiere saldo inicial ni cierre mensual**; los movimientos que muestra son solo de consulta histórica. |
| **Abierto** (verde) | Mes en el que se pueden registrar cobros y egresos. |
| **Cerrado** (gris oscuro) | Mes congelado: ya no admite nuevas operaciones ni anulaciones. |

#### 4.6.4 Cierre mensual (herencia de saldo)

El cierre se hace **en orden**: para cerrar un mes, todos los anteriores desde
el mes de inicio deben estar cerrados.

1. Elija el mes y pulse **Cerrar mes**.
2. Revise el aviso: *"Se cerrará {mes}. Saldo final X. Después del cierre no se
   podrán registrar ni anular operaciones en ese mes; el saldo final se traslada
   al mes siguiente."*
3. Escriba **notas aclaratorias** (opcional).
4. Pulse **Confirmar cierre**.

Al cerrar:

- Se congela el **saldo final** del mes.
- El saldo final se **hereda como saldo inicial** del mes siguiente
  (`saldo_final → saldo_inicial`).
- El mes queda **cerrado** y se registra en auditoría quién lo cerró y cuándo.

El mes siguiente **no necesita** que usted digite su saldo inicial: lo recibe
automáticamente. El botón de cierre se deshabilita y muestra el motivo si algo
falta (ver la tabla de bloqueos más abajo).

#### 4.6.5 Reabrir un mes (excepción)

Si hubo un error y hay que corregir un mes ya cerrado:

1. Abra el mes cerrado y pulse **Reabrir mes**.
2. Escriba el **motivo con al menos 20 caracteres** (el sistema cuenta los
   caracteres y no deja continuar si faltan).
3. Pulse **Confirmar reapertura**.

La reapertura sigue la regla **LIFO** (último en entrar, primero en salir):

- Solo se puede reabrir el **último mes cerrado**. Si hay dos cerrados,
  reabra primero el más reciente.
- El mes siguiente debe estar **abierto** y **sin operaciones registradas**
  (ni vigentes ni anuladas). Si ya tiene cobros o egresos, no se permite.
- La reapertura queda en auditoría con su usuario, fecha, motivo y el saldo
  final anterior.

#### 4.6.6 Bloqueo R5: un mes cerrado no admite operaciones

Una vez cerrado, el mes rechaza **cualquier operación con fecha en ese mes**:

- no se registran ni anulan **cobros/ingresos**;
- no se registran ni anulan **egresos** ni **comprobantes**;
- no se edita el **saldo inicial** de ese mes;
- no se cierra un mes que está **antes** del inicio contable.

Si el sistema rechaza algo por "mes cerrado", no intente forzarlo: o el
movimiento pertenece a otro mes, o hay que **reabrir** el período con motivo.

#### 4.6.7 Nota importante: ¿es obligatorio cerrar los meses?

**No.** Si la junta decide no cerrar meses, **los cobros y egresos se siguen
registrando normalmente en su respectivo mes**. El cierre es una herramienta de
control y orden, no un requisito para operar. Lo que sí se recomienda:

- definir el **mes de inicio contable** y el **saldo inicial** desde el primer
  día (es lo que permite ver el saldo y el estado de la caja);
- cerrar los meses al final de cada año para tener la historia congelada y
  auditable.

#### 4.6.8 Bloqueos frecuentes del botón «Cerrar mes»

| Motivo que muestra el sistema | Qué hacer |
|---|---|
| "El mes aún no ha finalizado." | Espere a que termine el mes en el calendario. |
| "Es anterior al inicio contable… No se cierra." | Ese mes es solo de consulta histórica. |
| "Inicie la contabilidad y registre el saldo inicial…" | Registre el saldo inicial (4.6.1). |
| "Debe cerrar {mes anterior} antes de cerrar {mes}." | Cierre los meses anteriores en orden. |
| "Falta el saldo inicial…: regístrelo antes de cerrar el mes." | Registre el saldo inicial de ese mes. |

#### 4.6.9 Descargar el control

Con el permiso *exportar informes*, el botón **Descargar control (PDF)** genera
el **Control de Ingresos y Egresos** del período con su detalle numerado de
movimientos (RF-11).

---

### 4.7 Informes y exportaciones

**Qué es:** los reportes financieros de la junta, en pantalla y para descargar.

Arriba se elige el **año** y el **mes** (o **Todos** para la vista anual).

#### Informe Financiero General

Muestra del período:

- Saldo inicial, ingresos vigentes, egresos vigentes y saldo final.
- **Ingresos por concepto** (tarifa mensual, conexión, reconexión…).
- **Egresos por tipo de gasto**.
- **Estado de abonados**: conexiones activas, al día, morosas, cortadas y deuda
  total.
- Notas aclaratorias.

#### Exportaciones

| Botón | Contenido |
|---|---|
| **Descargar informe (PDF)** | Informe Financiero General del mes elegido. |
| **Abonados (CSV)** | Listado completo de abonados y conexiones. |
| **Morosos (CSV)** | Reporte de cobro con la deuda por conexión. |

Si su rol no tiene permiso de exportación, verá el mensaje: *"Su rol puede
consultar los informes; la descarga de archivos está disponible para tesorería,
fiscalía, presidencia y administración."*

Los archivos se generan en el momento. El PDF del informe solo se descarga
cuando hay un mes elegido; los CSV viajan en formato UTF-8 compatible con Excel
y con el contenido saneado (una celda que empiece con `=` se guarda como texto,
no como fórmula).

#### Conciliación de talonarios

Compara los recibos del sistema con el talonario físico de la junta:

1. **Vista previa**: período propuesto, total del sistema, recibos anulados y
   última conciliación registrada.
2. Escriba el **total contado** en el talonario y las **observaciones**
   (obligatorias si hay diferencia).
3. Pulse **Registrar conciliación**.

> "Guardar solo registra la conciliación: **no altera recibos ni ingresos**."
> Solo tesorería y administración registran conciliaciones; los demás roles
> pueden consultarlas.

Debajo aparece el **historial** de conciliaciones registradas.

#### Reporte de regularizaciones

Muestra las regularizaciones históricas de la junta (pagos hechos fuera del
sistema), con filtros por estado y fechas, y tarjetas de **registros activos**,
**meses cubiertos** y **monto estimado cubierto**. Este reporte **no afecta
caja**.

---

### 4.8 Documentos

**Qué es:** el archivo privado de la junta. Tiene dos pestañas: **Documentos**
e **Importación de padrón**.

#### Pestaña «Documentos»

1. Pulse **Nuevo documento**.
2. Elija el **tipo** (ACTA, CONVENIO, PERSONERÍA JURÍDICA, SERVIDUMBRE, PLANO u
   OTRO), escriba el **título**, número, fecha y descripción.
3. Adjunte el archivo: **JPG, PNG, WEBP o PDF, hasta 5 MB**. El archivo queda
   guardado de forma **privada** (no es accesible para quien no tenga permiso).
4. **Descargar**: botón en cada documento para bajar el archivo original.

Los documentos **no se borran** desde la interfaz: se corrigen sus datos o se
sustituye el archivo.

#### Pestaña «Importación de padrón» (cuatro pasos)

Para cargar de una vez el padrón inicial desde un archivo **CSV o XLSX** de
hasta **5 MB** con columnas con encabezado. Requiere el permiso *importar datos*
(solo `ADMIN_JUNTA`).

| Paso | Qué ocurre |
|---|---|
| **1. Elegir archivo** | Suba el `.csv` o `.xlsx`. |
| **2. Asignar columnas** | El sistema lee los encabezados y le pide que asigne cada columna al campo del padrón. Marca los campos obligatorios que faltan. |
| **3. Vista previa** | Muestra cuántas filas están listas, cuántas están duplicadas y cuántas tienen error. **No escribe nada todavía.** |
| **4. Confirmación e importación** | Confirmación con advertencia; luego el resultado: filas importadas y **"Descargar reporte de omitidas (CSV)"** con las filas que no se pudieron importar. |

> **Antes de importar:** verifique la estructura del archivo y tenga un respaldo
> de sus datos. **La importación no se puede deshacer desde la interfaz.**

---

## 5. Flujos recomendados

### 5.1 Rutina diaria (tesorería)

1. **Inicio** → revisar el saldo del mes y los indicadores.
2. **Cobros y recibos → Cobrar** → buscar al abonado, elegir los meses,
   escribir quién paga, calcular, cobrar y entregar el recibo (PDF o impreso).
3. Si alguien paga en efectivo una reconexión, usar el cobro de conexión o la
   tarea correspondiente.
4. Al final del día, revisar **Recibos** para confirmar que todos los cobros del
   día quedaron registrados.

### 5.2 Rutina mensual

1. **Cobros → Mensualidades** → generar el período del mes (año, mes, día de
   vencimiento).
2. **Egresos** → registrar cada gasto con su comprobante y archivo el mismo día
   en que se paga.
3. **Mora** → revisar la lista de morosos y contactar a los deudores.
4. **Informes** → revisar el informe financiero del mes y exportar CSV si la
   junta lo solicita.
5. **Contabilidad** → al terminar el mes, cerrarlo (4.6.4). Si la junta decidió
   no cerrar meses, omita este paso: todo lo demás sigue funcionando igual.

### 5.3 Rutina anual

1. Cerrar diciembre (o el último mes del ejercicio).
2. Exportar **Abonados (CSV)** y **Morosos (CSV)** como respaldo de consulta.
3. Revisar con la junta el **reporte de regularizaciones** y las conciliaciones.
4. Confirmar que exista un **respaldo** reciente del sistema (lo realiza el
   operador del servidor; vea `MANUAL_INSTALACION.md`).

### 5.4 Si algo salió mal

| Situación | Qué hacer |
|---|---|
| Cobro equivocado | **Cobros → Recibos → Anular** con motivo. Vuelva a cobrar el mes. |
| Gasto equivocado | **Egresos → Anular** con motivo. Registre el correcto. |
| Mes cerrado con error | **Contabilidad → Reabrir mes** (motivo ≥ 20 caracteres), corregir y volver a cerrar. |
| Mes de inicio equivocado | **Contabilidad → Cambiar mes de inicio** (solo si aún no hay ningún mes cerrado). |
| Saldo inicial digitado mal | **Editar saldo inicial** en el mes de inicio (solo mientras siga abierto y no haya cierres). |

---

## 6. Preguntas frecuentes y errores comunes

**¿Por qué no me deja cerrar el mes actual?**
Casi siempre es una de estas razones: el mes aún no terminó en el calendario;
falta registrar el saldo inicial; o falta cerrar un mes anterior. El propio
botón deshabilitado muestra el motivo exacto debajo.

**¿Por qué no aparece el botón de cerrar / anular / cobrar?**
Su rol no tiene ese permiso. Pida a la administración (rol `ADMIN_JUNTA`) que
revise su rol en **Usuarios y roles**.

**Me equivoqué al digitar el saldo inicial.**
Mientras el mes de inicio siga **abierto** y no exista **ningún mes cerrado**,
use **Editar saldo inicial**. Si ya cerró un mes, debe **reabrir** los meses
hasta llegar al primero, corregir y volver a cerrar (todo queda en auditoría).

**Cambié el mes de inicio y desaparecieron meses.**
No se borró nada: los meses anteriores al nuevo inicio se marcaron como
**"Previo al inicio"**. Se siguen consultando desde el control, pero no
requieren saldo ni cierre.

**¿Puedo dejar de cerrar meses y seguir cobrando?**
Sí. Los cobros y egresos se registran normalmente en su respectivo mes aunque
nunca cierres ninguno. Lo único que pierdes es el histórico congelado y el
traslado automático de saldo.

**El sistema dice "mes cerrado" al registrar un egreso.**
Ese egreso tiene fecha en un mes cerrado. Corrija la fecha si pertenece a otro
mes, o **reabra** el período si de verdad hay que modificarlo.

**No me deja reabrir el mes.**
La reapertura es LIFO: solo el **último** mes cerrado, y solo si el mes
siguiente está abierto y **sin operaciones**. Si el mes siguiente ya tiene
cobros o egresos, primero tendría que anularlos — lo cual rara vez es correcto.
Consulte a la junta antes de forzar.

**Olvidé mi contraseña.**
Un administrador la restablece desde **Usuarios y roles → Restablecer
contraseña**. No hay envío de correo.

**La cuenta quedó bloqueada.**
Tras 5 intentos fallidos se bloquea 15 minutos. Espere o pida a la
administración que la restablezca.

**El recibo no se puede descargar.**
Pulse **Generar PDF** en la lista de recibos; si aún falla, reintente unos
segundos después. El archivo se genera en el servidor y se guarda de forma
privada.

**¿Por qué el QR de mi recibo no verifica?**
Los recibos antiguos, generados antes de que existiera esta función, no tienen
código ni QR. Solo los recibos nuevos lo llevan.

**Un documento subido no aparece.**
Revise los filtros y su permiso: los documentos son privados y cada junta solo
ve los suyos.

**Nunca haga esto:**

- compartir su contraseña;
- borrar volúmenes, carpetas `backups` o `archivos`;
- importar el padrón sin respaldo previo;
- cerrar un mes "para probar" sin saber cómo se reabre.

---

## 7. Dudas y soporte

| Para qué | A quién |
|---|---|
| Cómo operar el sistema (cobrar, cerrar, informes) | Junta directiva / tesorería |
| Usuarios, permisos y configuración | Administración (`ADMIN_JUNTA`) |
| Instalación, servidores, respaldos y actualizaciones | Técnico designado — ver [`MANUAL_INSTALACION.md`](MANUAL_INSTALACION.md) |

Registre en el acta de la junta quién recibe acceso al sistema: es una buena
práctica de control interno.
