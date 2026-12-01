# Guion de demostración para la comisión (≈15 minutos)

## Antes de entrar a la sala (30 min antes)

Abre una terminal para cada paso, en la carpeta `etl/`:

```bash
docker compose up -d                                     # MySQL + SFTP
python herramientas/simulador_sistemas_externos.py       # API Rinde Gastos + ERP (dejar abierta)
```
En la terminal donde vas a ejecutar el ETL, define la base de Railway:
```powershell
$env:DATABASE_URL = "<DATABASE_PUBLIC_URL de Railway>"   # PowerShell (Mac/Linux: export ...)
```
Checklist:
- [ ] Ensayo completo una vez: `python src/etl_aux_erp.py --perfil simulado --una-vez --limpiar-panel`
- [ ] Panel de Railway abierto y con la sesión iniciada.
- [ ] Carpeta `prueba/` con una copia de `data/demo/cabecera.csv` y `lineas.csv` (para el paso 6).
- [ ] Evidencia real de cuando trabajabas en TVN (capturas de `evidence/`, logs) a mano.
- [ ] Variable `SEED_RENDIDOR_PASSWORD` definida en Railway, para entrar al portal
      como `alexabet.villasmil@demo.local` en el paso 7. Abre esa sesión en una
      ventana de incógnito, así tienes el panel y el portal abiertos a la vez.
- [ ] Si en el ensayo registraste movimientos de fondos, quedan en la cartola
      (no se borran con `--limpiar-panel`). Revísalos o devuélvelos antes de entrar.

---

## 1. Contexto, con honestidad (1 min)

> "El sistema se construyó en TVN para integrar las rendiciones de Rinde Gastos
> con el ERP. Ahí operó contra los sistemas reales (muestro la evidencia).
> Al terminar perdí el acceso y, por confidencialidad, no puedo usar sus datos.
> Para esta defensa reemplacé **solo los sistemas externos** por simuladores
> que responden igual: una API con el mismo formato que Rinde Gastos, un
> MySQL y un servidor SFTP reales en Docker, y un ERP que devuelve su archivo
> de respuesta. **El código del ETL es el de producción, sin cambios.**"

Si mejoraste reglas después de TVN (dígito verificador del RUT, cuadratura,
duplicados, catálogo con vigencia, pruebas automáticas), dilo así: *"después
de la práctica revisé el sistema y agregué estas validaciones"*.

## 2. Arquitectura (1 min)

```
API Rinde Gastos ─► ETL Python ─► MySQL
 (v1 + v2)          extrae · normaliza · valida (catálogo contable)
                       │
                       ├─► CSV ─► SFTP ─► ERP ─► .out ─► ETL ─► MySQL
                       └─► PostgreSQL ─► Panel web (Railway)
                                           ├─ Contabilidad: validación, ERP, fondos por área
                                           └─ Portal del trabajador: rendiciones y saldo
```

## 3. Pruebas automáticas (1 min)

```bash
python -m unittest discover -s tests -v
```
Resultado: **32 pruebas OK**.
- 26 cubren las reglas de validación, los errores corregidos y el flujo completo.
- 6 son de integración: tu `rinde_gastos.py` contra la API simulada por HTTP.

## 4. Ejecución en modo producción (3 min)

```bash
python src/etl_aux_erp.py --perfil simulado --una-vez --limpiar-panel
```
Recorre el log con la comisión:

| Lo que aparece en el log | Qué demuestra |
|---|---|
| `getUsers` / `getExpenseReports pagina 1, 2...` / `getFundsRequest` | Consumo de la API v1 y v2 con paginación |
| `ExpenseReports deduplicados: 31 -> 30` | Manejo de inconsistencias de la API |
| `IVA gasto_id=...` / `OTHER TAX ... sumado al neto` | Reglas tributarias |
| `flexfield_combinaciones cargada` | Catálogo contable en MySQL |
| `Cabecera: 36 insertadas` | Persistencia en MySQL |
| `SFTP: subidos -> ..._Cabecera.csv (29 filas)` | Solo se envía lo válido |
| `MySQL: 29 documentos actualizados con la respuesta del ERP` | Ciclo de vuelta (`.out`) |
| Resumen final: **28 aprobados · 1 pendiente · 7 rechazados** | Validación |

Rechazados y su motivo:

| Documento | Motivo |
|---|---|
| REND-2004 | Centro de costo 9999 no existe en el catálogo |
| REND-2007 | RUT mal digitado (dígito verificador) |
| REND-2010 | Rendidor sin RUT en Rinde Gastos |
| REND-2013 | Combinación contable vencida |
| REND-2016 | Gasto con monto cero |
| REND-2019 | Gasto sin centro de costo |
| REND-2028 | Rendición sin gastos |

Opcional, para mostrar resiliencia: reinicia el simulador con
`--fallar-una-vez`. La API responde 503 y el log muestra al ETL reintentando.

## 5. Panel web en Railway (3 min)

Presiona **Actualizar**.
- **KPIs:** 36 documentos / 28 / 7 / 1 / 29 con respuesta del ERP.
- **Filtro RECHAZADO:** el motivo aparece bajo cada estado.
- **Pestaña Errores:** el detalle por documento y por línea.
- **Pestaña Respuestas ERP:** 29 `CONTABILIZADO`.
- **Pestaña Control ETL:** la corrida con su duración.
- **Ver líneas de REND-2001:** separación neto + IVA; el total coincide con el importe.
- **Pendientes:** selecciona REND-2022 → **Aprobar**. Es la revisión manual del analista.
- **Exportar → Informe PDF** con el filtro RECHAZADO activo: el informe trae
  el alcance (filtros), los indicadores, los gráficos, la tabla de documentos
  y el detalle de cada hallazgo. Muestra también **Documentos (CSV)**, que se
  abre directo en Excel.

## 6. Prueba en vivo: un error elegido por la comisión (2 min)

En `prueba/lineas.csv`, cambia el `seg3_ceco` de una línea de **REND-1001**
(o deja que alguien de la comisión elija el valor) y guarda. Luego ejecuta:

```bash
python src/etl_aux_erp.py --cabecera prueba/cabecera.csv --lineas prueba/lineas.csv
```
Al actualizar el panel, REND-1001 aparece **RECHAZADO** con el motivo exacto.
Este comando usa el modo de archivos (`demo`), que aplica el mismo validador.

## 7. Fondos por área: el saldo de cada trabajador (3 min)

Este paso va **después del 6**: el perfil simulado del paso 4 usa RUT que no
están en el maestro de trabajadores, así que hasta aquí los fondos no muestran
consumo. El paso 6 publica los documentos de demo, que sí son de trabajadores
del maestro.

> "Cada área tiene un presupuesto y lo reparte entre sus trabajadores como
> fondo por rendir. El saldo no se guarda en ninguna tabla: se calcula cada vez
> como lo asignado, menos lo que el ETL aprobó, menos lo que está en revisión.
> Lo rechazado no descuenta, porque no llegó a Contabilidad."

**Panel → Fondos por área** (sesión de administrador):
- **Resumen:** presupuesto total $10.500.000 en 4 áreas y lo que queda sin repartir.
- **Operaciones → Diego Navarro:** $600.000 asignados. Como REND-1001
  ($73.620) quedó rechazada en el paso 6, su saldo es **$353.260** y no
  $279.640. Es la prueba en vivo de que lo rechazado no descuenta.
- **Gerencia de Proyectos → Alexabet Villasmil → Mover fondos:** escribe
  $1.200.000. La vista previa avisa que el área solo tiene $1.000.000 sin asignar y el botón
  queda bloqueado: no se puede repartir más que el presupuesto. Cambia a
  **$200.000**, elige la glosa sugerida y registra. El movimiento aparece en
  "Últimos movimientos".

**Portal** (ventana de incógnito, `alexabet.villasmil@demo.local`):
- **Mi fondo:** saldo disponible, medidor de uso y desglose (asignado,
  aprobado y en revisión). Presiona **Actualizar**: el saldo sube en $200.000.
- **Cartola del fondo:** cada asignación y cada rendición aprobada con el
  saldo que queda después. Al tocar una rendición se abre su detalle.
- **Nueva rendición:** agrega un gasto y muestra el recuadro "Tu fondo", que
  calcula en vivo cuánto le quedaría. Al enviarla queda **En revisión** y el
  saldo baja de inmediato (comprometido), aunque el ETL todavía no la procese.
- **Rendición rechazada:** abre una en rojo. Muestra cada error (por ejemplo,
  "El total declarado no coincide con la suma de sus gastos"), por qué la
  política lo exige y qué hacer, sin códigos contables.
- Vuelve al panel → Fondos por área → Gerencia de Proyectos: la barra de Alexabet
  muestra en ámbar lo que está en revisión.

---

## Preguntas probables

**¿Qué cambia para operar con los sistemas reales?** Solo la configuración:
URLs y llaves de la API, MySQL y SFTP en `config.local.yaml`. No cambia código.

**¿El ERP simulado valida?** No: contabiliza lo que recibe. La validación
la hace el ETL antes de enviar. Si el ERP real rechaza algo en su `.out`, el
procesador lo registra como `RECHAZADO_ERP` / `PROCESADO_ERROR`.

**¿Qué pasa si falla el SFTP?** La corrida queda como **FALLIDO** en el
panel y los documentos se marcan como "no enviados". Esto está probado.

**¿Qué pasa si falta el catálogo de cuentas?** El ETL se detiene en vez de
aprobar a ciegas (`exigir_catalogo: true`).

**¿Por qué el saldo del fondo no se guarda en la base?** Porque se
desfasaría. El ETL puede volver a validar un documento y cambiarle el estado;
si el saldo estuviera guardado habría que corregirlo a mano. Calculándolo cada
vez a partir de las asignaciones y de los documentos, siempre coincide con lo
que el ETL publicó.

**¿Un trabajador puede rendir más de lo que tiene asignado?** Sí. El gasto ya
se hizo, así que el portal no bloquea el envío: avisa que supera el saldo, y
la diferencia la revisa Contabilidad con el área. Lo que sí se bloquea es que
el administrador reparta más que el presupuesto del área o descuente más que
el saldo del trabajador.

**¿Un trabajador puede ver o mover fondos de otro?** No. Las API de fondos
exigen el rol de administrador (o de consulta, solo para ver), y el portal
filtra siempre por el RUT de la cuenta con sesión, nunca por un dato que venga
en la petición.
