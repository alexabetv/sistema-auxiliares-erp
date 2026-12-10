# Sistema Auxiliares ERP

Proyecto de título: sistema que automatiza la integración de rendiciones de
gastos entre Rinde Gastos y un ERP contable. Valida cada documento con reglas
de negocio y contables, y ofrece un panel web de gestión y seguimiento.

> **Datos:** esta versión usa datos 100 % ficticios (personas, RUT y montos
> inventados) y no contiene información de ninguna empresa. Ya no hay acceso a
> la API de Rinde Gastos ni al ERP originales, así que el ETL incluye un
> **modo demo** que reemplaza esas conexiones sin cambiar la lógica de
> validación.

## Estructura

| Carpeta | Contenido |
|---|---|
| `etl/` | Proceso Python: extrae, normaliza, **valida**, genera los CSV para el ERP, los transfiere y publica el resultado en el panel. |
| `frontend/` | Panel web (Next.js + Prisma 7 + PostgreSQL) con login, facturas, errores, respuestas del ERP e historial de corridas. |
| `database/` | Documentación del esquema (`schema.sql`). |
| `docs/` | Entregables de cada fase del proyecto de título. |
| `DEPLOY.md` | Guía paso a paso para publicarlo en Railway. |
| `GUION_PRESENTACION.md` | Guion para la demostración ante la comisión. |

## Flujo

```
Archivos Rinde Gastos ──► ETL Python ─────────────────────────────► CSV ERP ──► SFTP ──► ERP
 (API o CSV demo)          normaliza → valida (catálogo contable)     (solo docs        │
                                         │                             no rechazados)   │ .out
                                         ▼                                              ▼
                                 PostgreSQL ◄───────────── respuestas del ERP ──────────┘
                                         │
                                         ▼
                                    Panel web
```

## Probarlo rápido en tu computador

```bash
# 1) Base de datos + panel web (requiere Docker Desktop)
cd frontend
docker compose up                     # http://localhost:3000  (admin@auxerp.cl / admin123; trabajador@auxerp.cl / trabajador123)

# 2) En otra terminal: validar los archivos y publicar en el panel
cd etl
pip install -r requirements.txt
export DATABASE_URL="postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
#   Windows PowerShell: $env:DATABASE_URL = "postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
python src/etl_aux_erp.py --limpiar-panel

# 3) Pruebas automáticas
python -m unittest discover -s tests -v   # 32 pruebas
```

Sin Docker ni base de datos también funciona: `python src/etl_aux_erp.py` guarda
el resultado en `etl/data/salida/panel_demo.db` (SQLite) y en los CSV de salida.

Para publicarlo en internet, ver **[DEPLOY.md](./DEPLOY.md)**.

## Tres formas de ejecutar el ETL

| Forma | Qué ejecuta | Para qué |
|---|---|---|
| `python src/etl_aux_erp.py` (modo `demo`) | Validación, CSV para el ERP, ERP simulado en carpeta y panel. Lee CSV directamente | Demo rápida, sin Docker |
| `python src/etl_aux_erp.py --perfil simulado` | **Todo el código de producción**: API (simulada), MySQL y SFTP reales en Docker, ERP simulado y panel | Demostrar el sistema completo |
| `modo: produccion` + `config.local.yaml` | Lo mismo, contra los sistemas reales de Rinde Gastos y del ERP | Operación real (requiere acceso) |

Detalle en [etl/README.md](./etl/README.md).

## Correcciones de esta versión

**ETL y validación**

- La tabla de combinaciones contables no existía, así que todo se aprobaba sin
  revisar. Ahora existe un catálogo en `etl/data/maestros/` y, si falta, el ETL
  se detiene.
- Todas las líneas quedaban con la advertencia falsa "Fecha Factura vacía".
- Los segmentos se comparaban como texto (`'01'` ≠ `1`).
- Los documentos con error se enviaban igual al ERP. Ahora quedan retenidos y
  se registra el motivo.
- Las fechas `DD/MM/YYYY` se insertaban en columnas `DATE` de MySQL, que las
  rechaza.
- Había un bucle infinito sin pausa (CPU al 100 %), rutas relativas que hacían
  fallar el ETL según la carpeta de ejecución, y descripciones con saltos de
  línea que rompían el CSV.
- Reglas nuevas: RUT con dígito verificador, cuadratura de importe vs. líneas,
  duplicados, fechas inexistentes o futuras, líneas huérfanas y combinaciones
  vencidas.
- El panel mostraba estados **al azar** (`seed.ts`, `generar_datos_demo.py`).
  Ahora muestra el resultado real del ETL.

**Frontend (Prisma 7 y Railway)**

- `url` en `schema.prisma` (no permitido en Prisma 7), seed configurado en
  `package.json` (Prisma 7 lo ignora), falta del adapter `@prisma/adapter-pg`,
  ruta de importación del cliente generado y `prisma generate` que nunca se
  ejecutaba.
- El Dockerfile levantaba `next dev` y nunca compilaba, por lo que
  `next start` fallaba en Railway.
- El seed borraba todos los datos en cada despliegue.
- Se eliminó código muerto que llamaba a la API de TVN, el `.env` con un
  secreto y el `package-lock.json` duplicado.
