# Guion de demostración para la comisión (≈12 minutos)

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

## 6. Prueba en vivo: un error elegido por la comisión (2 min)

En `prueba/lineas.csv`, cambia el `seg3_ceco` de una línea de **REND-1001**
(o deja que alguien de la comisión elija el valor) y guarda. Luego ejecuta:

```bash
python src/etl_aux_erp.py --cabecera prueba/cabecera.csv --lineas prueba/lineas.csv
```
Al actualizar el panel, REND-1001 aparece **RECHAZADO** con el motivo exacto.
Este comando usa el modo de archivos (`demo`), que aplica el mismo validador.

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
