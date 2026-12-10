---
titulo: Política de Rendición de Gastos y Fondos por Rendir
empresa: Empresa Ficticia S.A.
version: 1.0
vigencia: 2026
---

> **Documento ficticio elaborado con fines académicos. Empresa Ficticia S.A. no existe.**
> Esta política acompaña al proyecto Sistema Auxiliares ERP. Las reglas marcadas
> como **[Validada por el ETL]** son las que el sistema revisa automáticamente;
> las marcadas como **[Regla de la empresa]** se controlan de forma manual.

# Política de Rendición de Gastos y Fondos por Rendir

## 1. Objetivo y alcance {#objetivo-alcance}

Esta política fija cómo se rinden los gastos de trabajo en Empresa Ficticia S.A. y
qué condiciones debe cumplir cada rendición para registrarse en la contabilidad.

Se aplica a todas las personas que reciben un fondo por rendir o pagan gastos de
trabajo con su propio dinero. Cubre dos tipos de documento:

| Tipo | Prefijo | Qué representa |
|---|---|---|
| Solicitud de fondo | `SOL-` | Dinero entregado por adelantado (anticipo) a una persona |
| Rendición de gastos | `REND-` | Detalle de los gastos realizados, que puede descontar un anticipo `SOL-` |

Las rendiciones se registran en la plataforma de rendiciones o en el **portal
del trabajador** del panel (con un número `REND-` desde el 3001). En ambos casos, el proceso
automático (ETL) las revisa con las mismas reglas antes de enviarlas al ERP. Un
documento solo llega a la contabilidad si supera las revisiones de esta política.

En el portal, cada trabajador ingresa con el correo de la empresa. Sus datos
(nombre, RUT, cargo y centro de costo) se toman del maestro de trabajadores, por
lo que no debe volver a escribirlos. El portal revisa cada gasto mientras se
ingresa y avisa qué corregir antes de enviar.

## 2. Plazos de rendición {#plazos}

**[Regla de la empresa]**

- Cada gasto se rinde dentro de los **30 días corridos** desde la fecha del
  comprobante.
- Un fondo por rendir (`SOL-`) se cierra con su rendición dentro de los
  **15 días corridos** después de terminada la actividad para la que se pidió.
- El saldo no usado de un anticipo se devuelve en el mismo plazo.
- Los gastos del mes se rinden, a más tardar, el **quinto día hábil del mes
  siguiente**, para que entren al cierre contable correcto.

El ETL no controla estos plazos. Los revisa el área de Contabilidad al aprobar
cada rendición.

## 3. Datos del rendidor {#datos-rendidor}

**[Validada por el ETL]**

Cada documento identifica a la persona que rinde con su RUT y su nombre.

- El **RUT es obligatorio** y debe tener un **dígito verificador correcto**
  (cálculo módulo 11). Se acepta con o sin puntos y siempre con guion, por
  ejemplo `12.345.678-5` o `12345678-5`. Un RUT vacío o con el dígito
  incorrecto **rechaza** el documento.
- El **nombre** debe venir informado. Si falta, el documento sigue su curso pero
  queda **pendiente** de revisión.
- Todas las líneas de un documento pertenecen a la misma persona. Si una línea
  trae un RUT distinto al de la cabecera, el documento queda **pendiente**.

Mensajes que muestra el panel:

- `RUT del proveedor vacio` — rechaza.
- `RUT del proveedor invalido (...)`: el dígito verificador no corresponde — rechaza.
- `Nombre del proveedor vacio` — pendiente.
- `RUT de la linea (...) distinto al de la cabecera (...)` — pendiente.

## 4. Fechas del documento {#fechas}

**[Validada por el ETL]**

- La **fecha del documento es obligatoria**. Se acepta en los formatos
  `dd/mm/aaaa`, `aaaa-mm-dd` o `dd-mm-aaaa`.
- La fecha debe **existir en el calendario**. Una fecha como el 31 de febrero
  **rechaza** el documento.
- Una fecha **posterior al día de la revisión** no rechaza el documento, pero lo
  deja **pendiente**: un gasto no puede haber ocurrido en el futuro, así que el
  analista debe confirmar si hubo un error de digitación.
- Si se informa una fecha contable, también debe ser válida.

Mensajes que muestra el panel:

- `Fecha de factura vacia` — rechaza.
- `Fecha de factura invalida (...)` — rechaza.
- `Fecha contable invalida (...)` — rechaza.
- `Fecha de factura futura (...)` — pendiente.

## 5. Documentos de respaldo {#respaldos}

**[Regla de la empresa]**

- Cada gasto se respalda con una **boleta o factura** legible, emitida a nombre
  de Empresa Ficticia S.A. cuando corresponda.
- Si no existe comprobante (por ejemplo, un peaje sin ticket), se adjunta una
  declaración simple del gasto, firmada por la persona y su jefatura.
- El comprobante se sube a la plataforma de rendiciones junto con el gasto.
- Cada gasto lleva una **descripción** que explique su motivo. **[Validada por
  el ETL]** Si falta la descripción del documento o de una línea, el documento
  queda **pendiente**.

El ETL no revisa los archivos de respaldo; solo revisa que exista la
descripción.

Mensajes que muestra el panel:

- `Descripcion vacia` — pendiente.
- `Descripcion de linea vacia` — pendiente.

## 6. Cuadratura del documento {#cuadratura}

**[Validada por el ETL]**

Un documento se compone de una **cabecera** (el total) y una o más **líneas**
(el detalle de cada gasto).

- El **importe de la cabecera debe ser igual a la suma de sus líneas**. Se
  acepta una diferencia de hasta **$1** por redondeo. Una diferencia mayor
  **rechaza** el documento.
- El importe de la cabecera debe ser **numérico y mayor que cero**.
- Todo documento debe tener **al menos una línea**. Una cabecera sin líneas se
  **rechaza**.
- Toda línea debe pertenecer a un documento existente. Una línea sin cabecera
  (huérfana) se registra como **error** y no se envía al ERP.
- La moneda habitual es **CLP**; también se aceptan USD, EUR y UF. Otra moneda
  deja el documento **pendiente**.

Mensajes que muestra el panel:

- `Importe de cabecera (...) no cuadra con la suma de sus N lineas (...)` — rechaza.
- `Importe de factura no numerico (...)` — rechaza.
- `Importe de factura debe ser mayor a cero (...)` — rechaza.
- `Documento sin lineas de detalle` — rechaza.
- `Linea sin documento de cabecera (huerfana)` — error.
- `Divisa no habitual (...)` — pendiente.

## 7. Tratamiento del IVA y otros impuestos {#impuestos}

**[Regla de la empresa, aplicada al preparar los datos]**

- Cuando un gasto tiene **IVA recuperable**, se registra en dos líneas: una con
  el **monto neto** en la cuenta de gasto que corresponda y otra con el **IVA**
  en la cuenta **110221020** (IVA crédito fiscal). En el panel, la línea de
  impuesto se identifica con el prefijo `[IVA]` en su descripción.
- Un gasto **exento** o sin impuesto se registra en una sola línea por su
  monto total.
- Las dos líneas de un gasto con IVA cuentan para la cuadratura
  ([sección 6](#cuadratura)): neto más IVA debe igualar el total.

El ETL no recalcula el IVA (por ejemplo, no revisa que sea el 19% del neto).
Lo que sí valida es que la cuenta de IVA y su centro de costo formen una
combinación vigente ([sección 8](#combinaciones)) y que el documento cuadre.

## 8. Combinaciones contables vigentes {#combinaciones}

**[Validada por el ETL]**

Cada cabecera y cada línea se imputan a una **combinación contable** formada
por tres segmentos: **compañía**, **cuenta** y **centro de costo (CeCo)**.

- En la **cabecera**, la compañía y la cuenta son obligatorias. Si no se informa
  el centro de costo, se usa `00`.
- En cada **línea**, los tres segmentos son obligatorios.
- La combinación debe **existir** en el catálogo y estar **vigente**.

**Compañía:** `01` (Empresa Ficticia S.A.).

**Cuentas:**

| Cuenta | Uso |
|---|---|
| 210171010 | Fondos por rendir (pasivo). Va en la cabecera de cada documento |
| 610110010 | Movilización: pasajes, peajes, estacionamiento y combustible |
| 610120020 | Alimentación en jornadas de trabajo |
| 610130030 | Traslados en taxi o transporte de aplicación |
| 610140040 | Materiales y útiles |
| 110221020 | IVA crédito fiscal (ver [sección 7](#impuestos)) |
| 110225050 | Cuenta transitoria para anticipos y gastos sin categoría |

**Centros de costo:** `4301` (Operaciones), `4601` (Comercial), `5201` (Producción),
`9401` (Administración) y `9501` (Gerencia de Proyectos), más `00` solo para la
cuenta de fondos por rendir.

**Catálogo de combinaciones (compañía 01):**

| Cuenta | 00 | 4301 | 4601 | 5201 | 9401 | 9501 |
|---|---|---|---|---|---|---|
| 210171010 | Vigente | – | – | – | – | – |
| 610110010 | – | Vigente | Vigente | Vigente | Vigente | Vigente |
| 610120020 | – | Vigente | Vigente | Vigente | Vigente | Vigente |
| 610130030 | – | Vigente | Vigente | Vigente | Vigente | Vigente |
| 610140040 | – | **Vencida** | Vigente | Vigente | **No existe** | Vigente |
| 110221020 | – | Vigente | Vigente | Vigente | Vigente | Vigente |
| 110225050 | – | Vigente | Vigente | Vigente | Vigente | Vigente |

Qué significa cada caso:

- **Combinación inexistente:** esa cuenta no está habilitada para ese centro de
  costo (por ejemplo, materiales `610140040` en el CeCo `9401`). El gasto se
  imputó mal y hay que corregir la cuenta o el centro de costo.
- **Combinación vencida:** existió, pero se cerró y ya no acepta movimientos
  (por ejemplo, `610140040` en el CeCo `4301`). El gasto debe imputarse a una
  combinación vigente.
- Ambos casos **rechazan** el documento.
- Si el catálogo no se puede cargar, el proceso **se detiene** y no aprueba
  ningún documento sin revisarlo.

Mensajes que muestra el panel:

- `Combinacion contable 01.cuenta.ceco no existe en el catalogo` — rechaza.
- `Combinacion contable 01.cuenta.ceco esta vencida (no vigente)` — rechaza.
- `Segmento 1 (Compania) vacio`, `Segmento 2 (Cuenta pasivo) vacio` (cabecera) — rechaza.
- `Segmento 1 (Compania) vacio`, `Segmento 2 (Cuenta) vacio`,
  `Segmento 3 (Centro de costo) vacio` (línea) — rechaza.

## 9. Documentos duplicados y gastos en cero {#duplicados-cero}

**[Validada por el ETL]**

- Todo documento debe tener **número** (por ejemplo, `REND-1001`). Un documento
  sin número se **rechaza**.
- Un número de documento **no se puede repetir** dentro de la misma carga. Si
  aparece dos o más veces, se conserva solo la primera aparición y el documento
  se **rechaza** hasta aclarar cuál es el correcto.
- Una línea con **monto cero** no representa un gasto y **rechaza** el
  documento.
- Una línea con monto que no es un número **rechaza** el documento.
- Una línea con **monto negativo** (por ejemplo, una devolución) se acepta,
  pero deja el documento **pendiente** para que el analista confirme que es
  correcta.

La revisión de duplicados se hace dentro de cada carga. Un documento que ya se
envió en una carga anterior se actualiza en el panel con su nuevo resultado.

Mensajes que muestra el panel:

- `Numero de documento vacio` — rechaza.
- `Documento duplicado en el archivo (N veces)` — rechaza.
- `Monto de linea en cero` — rechaza.
- `Monto de linea no numerico (...)` — rechaza.
- `Monto de linea negativo (...)` — pendiente.

## 10. Estados de un documento {#estados}

Después de la revisión, cada documento queda en uno de tres estados. Un
documento toma el estado más grave entre los de su cabecera y sus líneas.

| Estado en el panel | Resultado de la revisión | ¿Se envía al ERP? |
|---|---|---|
| **Aprobado** | Cumple todas las reglas | Sí |
| **Pendiente** | Tiene observaciones (advertencias), pero ningún error | Sí, marcado para revisión |
| **Rechazado** | Tiene al menos un error | No, queda retenido |

Qué hace el analista en cada caso:

- **Aprobado:** no requiere acción. Revisa en el panel que el ERP haya
  respondido **CONTABILIZADO**. Si el ERP lo rechaza, revisa el motivo con
  Contabilidad.
- **Pendiente:** lee cada observación del documento. Si la observación se
  justifica (por ejemplo, una devolución con monto negativo), lo aprueba
  manualmente. Si es un error de digitación, pide la corrección a la persona
  que rindió y, si corresponde, lo rechaza.
- **Rechazado:** el documento no llegó al ERP. El analista informa el motivo a
  la persona que rindió, que debe corregirlo en la plataforma de rendiciones.
  En la siguiente carga, el documento corregido se revisa de nuevo. Un analista
  también puede rechazar manualmente un documento que el sistema aprobó, si
  detecta un problema que el ETL no revisa (por ejemplo, la falta de respaldo).

Respuestas posibles del ERP: **CONTABILIZADO** (registrado en la contabilidad),
**RECHAZADO_ERP** (el ERP no lo aceptó) o **EN_PROCESO** (sin respuesta final).

## 11. Uso de datos del panel {#uso-datos}

**[Regla de la empresa]**

**Qué datos personales se tratan.** El RUT y el nombre de la persona que rinde,
junto con los datos de sus gastos (fechas, montos, descripciones e
imputación contable).

**Con qué fin.** Solo para revisar las rendiciones, registrarlas en la
contabilidad y responder a auditorías. No se usan para otros fines.

**Quién accede.** Solo personas con una cuenta, cada una a lo que le corresponde:

- **Administrador (Contabilidad):** ve toda la información, puede aprobar o
  rechazar documentos manualmente y crea, desactiva o restablece las cuentas de
  los trabajadores.
- **Consulta (Contabilidad):** ve la información del panel, sin modificarla.
- **Rendidor (trabajador):** ve **solo sus propias rendiciones**, su fondo
  (regular y de emergencia), lo que se le debe reembolsar, los totales de su
  área y sus datos bancarios. Puede ingresar rendiciones nuevas. No puede ver
  datos de otras personas.

**Segregación de funciones.** La información contable (plan de cuentas,
centros de costo, catálogo de combinaciones, mensajes técnicos de la revisión y
respuestas del ERP) es de uso exclusivo de Contabilidad. El portal del
trabajador no la recibe: el trabajador elige solo el tipo de gasto y el sistema
asigna la imputación contable. Así se evita que un rol operativo conozca o
manipule la imputación de sus propios gastos (ISO/IEC 27001, controles de
segregación de funciones y de restricción de acceso a la información).

**Cómo se protegen.**

- El panel exige iniciar sesión, y las contraseñas se guardan cifradas (bcrypt).
  Cada consulta a los datos verifica la sesión y el rol de quien consulta.
- Las cuentas de los trabajadores las crea Contabilidad con una contraseña
  temporal, que el trabajador debe reemplazar en su primer ingreso. Una cuenta
  desactivada pierde el acceso de inmediato.
- El panel guarda el **RUT de quien rinde** en cada documento, con un solo fin:
  mostrar a cada trabajador únicamente sus rendiciones. El portal toma el RUT
  de la cuenta con la que se ingresó, nunca de lo que se escriba en la pantalla,
  y lo muestra parcialmente oculto.
- Los **datos bancarios** los registra el propio trabajador y la cuenta debe
  estar a su nombre (titular y RUT se toman de su ficha). Una vez guardada, el
  portal la muestra enmascarada; el número completo solo lo ve el
  Administrador al transferir un reembolso.
- Las credenciales de los sistemas se guardan fuera del código fuente.

**Cuánto se conservan.** Los datos de las rendiciones se conservan mientras
sean necesarios para la contabilidad y las auditorías, y por un máximo de
**6 años** desde el cierre del ejercicio. Después se eliminan o se anonimizan.

**Derechos de las personas.** Quien rinde puede pedir a Contabilidad ver o
corregir sus datos.

## 12. Fondos de emergencia y reembolsos {#reembolsos}

**[Regla de la empresa]**

- Cada área tiene, además de su presupuesto, una **reserva de emergencia** para
  imprevistos del trabajo (por ejemplo, una reparación en terreno). El
  trabajador la solicita a su jefatura y Contabilidad registra el **fondo de
  emergencia** en su cuenta; se suma a su saldo y se rinde igual que el fondo
  regular.
- Si las rendiciones **aprobadas** de un trabajador superan todo lo que se le
  entregó (fondo regular, de emergencia y reembolsos anteriores), la diferencia
  la pagó de su bolsillo. Ese monto aparece en su portal como **por
  reembolsar**.
- Tesorería transfiere el reembolso a la cuenta bancaria que el trabajador
  registró en el portal. Sin cuenta registrada no se puede reembolsar.
- Lo que está **en revisión** o **rechazado** no genera reembolso hasta que se
  apruebe.
