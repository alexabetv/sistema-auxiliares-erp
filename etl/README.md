# ETL Auxiliares ERP

## Uso

```bash
pip install -r requirements.txt

python src/etl_aux_erp.py                    # valida data/demo/*.csv y publica en el panel
python src/etl_aux_erp.py --limpiar-panel    # igual, pero primero borra las facturas del panel
python src/etl_aux_erp.py --cabecera mi_cab.csv --lineas mis_lineas.csv   # validar otros archivos
python src/etl_aux_erp.py --sin-panel        # solo valida y genera los CSV
python -m unittest discover -s tests -v      # 32 pruebas automáticas
python src/generar_csv_demo.py               # regenera los datos ficticios y el catálogo
```

¿Dónde se publica el resultado?

- Si existe la variable `DATABASE_URL`, en la base PostgreSQL del panel.
- Si no existe, en `data/salida/panel_demo.db` (SQLite).

## Modo producción completo, en tu computador (perfil `simulado`)

Ejecuta el **código de producción tal cual** (`rinde_gastos.py`, MySQL, SFTP y
`.out`) contra sistemas que imitan a los de TVN.

| Sistema | Cómo se reemplaza |
|---|---|
| API Rinde Gastos v1 y v2 | `herramientas/simulador_sistemas_externos.py`: servidor HTTP con el mismo JSON, autenticación Bearer, paginación y filtro de fechas |
| MySQL | Contenedor MySQL 8.4 real (`etl/docker-compose.yml`) |
| Servidor SFTP | Contenedor OpenSSH/SFTP real (`etl/docker-compose.yml`) |
| ERP | El mismo simulador: lee lo que llega a `in/` y deja la respuesta `.out` en `out/` |
| Panel | PostgreSQL del panel (`frontend/docker-compose.yml`, o Railway con `DATABASE_URL`) |

Pasos (requiere Docker Desktop), cada uno en su propia terminal, desde `etl/`:

```bash
# 1) MySQL + SFTP
docker compose up -d

# 2) Panel web y su base (desde frontend/)
cd ../frontend && docker compose up

# 3) API de Rinde Gastos + ERP simulados (deja esta terminal abierta)
python herramientas/simulador_sistemas_externos.py

# 4) El ETL en modo produccion
python src/etl_aux_erp.py --perfil simulado --una-vez
```

Opcional: con `--fallar-una-vez`, el simulador responde 503 la primera vez y
el log muestra al ETL reintentando.

Si quieres publicar en Railway en vez de la base local, define antes
`DATABASE_URL` con la `DATABASE_PUBLIC_URL` de Railway.

## Modos (`config/config.yaml` → `modo`, o variable `ETL_MODO`)

| Paso | `demo` | `produccion` |
|---|---|---|
| Extracción | `data/demo/*.csv` (o `--cabecera`/`--lineas`) | API Rinde Gastos v1+v2 |
| Catálogo contable | `data/maestros/flexfield_combinaciones.csv` | Tabla MySQL `flexfield_combinaciones` (se carga desde el mismo CSV si está vacía) |
| Validación | **misma** (`validador_flexfield.py`) | **misma** |
| Persistencia | – | MySQL (`Cabecera`, `Lineas`, `etl_control`) |
| Transferencia | `data/sftp_simulado/in/` | SFTP real |
| Respuesta del ERP | ERP simulado → `.out` en `data/sftp_simulado/out/` | `.out` real descargado por SFTP |
| Lectura del `.out` | **mismo** procesador | **mismo** procesador |
| Panel web | PostgreSQL (`DATABASE_URL`) | PostgreSQL, si se define `DATABASE_URL` |

Las credenciales de producción van en `config/config.local.yaml`, que no se sube
a git y sobrescribe los valores de `config.yaml`.

## Archivos generados en cada corrida

| Archivo | Contenido |
|---|---|
| `data/salida/cabecera_erp.csv`, `lineas_erp.csv` | Lo que se envía al ERP: solo documentos válidos o con advertencias |
| `data/salida/errores_validacion.csv` | Cada error y advertencia, con su documento y línea |
| `logs/etl.log` | Log completo de la corrida |

## Reglas de validación

| Nivel | Regla |
|---|---|
| ERROR | RUT vacío o con dígito verificador incorrecto |
| ERROR | Fecha de factura vacía o inexistente, fecha contable inválida |
| ERROR | Importe no numérico o ≤ 0; importe de la cabecera ≠ suma de las líneas (tolerancia configurable) |
| ERROR | Documento sin líneas, documento duplicado, línea huérfana |
| ERROR | Segmento contable vacío; combinación inexistente o vencida en el catálogo |
| ERROR | Monto de línea no numérico o en cero |
| ADVERTENCIA | Fecha futura, descripción vacía, divisa no habitual, monto de línea negativo, RUT de la línea distinto al de la cabecera |

- Un documento con **ERROR** queda **RECHAZADO** y no se envía al ERP.
- Un documento con **ADVERTENCIA** se envía, pero queda **PENDIENTE** de
  revisión en el panel.
