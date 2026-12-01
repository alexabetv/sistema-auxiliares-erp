# Cómo desplegar el proyecto en Railway

Resultado final: un link público (`https://algo.up.railway.app`) con el panel web,
y el ETL publicando en esa misma base de datos los resultados **reales** de la
validación.

```
 Tu computador (o Railway)            Railway
 ┌──────────────────────┐   escribe   ┌────────────┐   lee   ┌─────────────┐
 │ ETL Python (etl/)    │ ──────────► │ PostgreSQL │ ◄────── │ Panel web   │
 │ valida los archivos  │             └────────────┘         │ (frontend/) │
 └──────────────────────┘                                    └─────────────┘
```

---

## Paso 0: Tener el proyecto en GitHub

Railway despliega desde GitHub. El repositorio **es** la carpeta
`sistema-auxiliares-erp` (en su raíz están `frontend/`, `etl/` y este archivo).

- Antes de cada commit, revisa que **no** aparezcan `frontend/.env`,
  `etl/config/config.local.yaml`, `etl/data/entrada/` ni `etl/data/salida/`.
  Ya están en `.gitignore`.
- **Sí** se versionan: `etl/config/config.yaml` (solo valores de ejemplo),
  `etl/data/demo/`, `etl/data/maestros/` y las migraciones de Prisma.
- No subas documentos con datos personales (RUT, teléfono, dirección). La guía
  1.5 de `docs/` está en `.gitignore` por ese motivo.

---

## Paso 1: Crear el proyecto y la base de datos

1. Entra a [railway.com](https://railway.com) con tu cuenta de GitHub.
2. Haz clic en **New Project → Deploy PostgreSQL**. Esto crea un servicio llamado `Postgres`.

---

## Paso 2: Desplegar el panel web

1. En el mismo proyecto: **Create → GitHub Repo →** elige tu repositorio.
2. En el servicio nuevo, ve a **Settings → Source → Root Directory** y escribe la
   ruta de la carpeta del frontend **dentro del repositorio**:
   ```
   frontend
   ```
   No escribas `sistema-auxiliares-erp/frontend`: esa carpeta es la raíz del
   repositorio, y con esa ruta Railway no encuentra el `Dockerfile`.
3. Railway detecta el `Dockerfile` de esa carpeta y lo usa. Ese archivo instala,
   compila, aplica las migraciones, crea el usuario demo y levanta la app.
   **Deja vacío "Custom Build Command" y "Custom Start Command"** (en
   Settings → Build y Settings → Deploy). Si habías puesto el comando de la guía
   anterior, bórralo: con él la app no arranca.
4. En la pestaña **Variables** agrega:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway lo reemplaza por la URL interna de la base) |
| `NEXTAUTH_URL` | La URL pública del paso 5, por ejemplo `https://tu-app.up.railway.app` |
| `NEXTAUTH_SECRET` | Un texto aleatorio largo. Genéralo en tu computador: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `SEED_ADMIN_EMAIL` | `admin.alexabet@demo.local` |
| `SEED_ADMIN_PASSWORD` | La contraseña que usarás en la demo. No uses `Demo1234!`: es la de desarrollo local y aparece en el README |
| `SEED_ADMIN_NAME` | `Alexabet Villasmil` |
| `EMPRESA_DOMINIO` | `demo.local`: dominio de los correos de los trabajadores (portal del rendidor) |
| `SEED_RENDIDOR_PASSWORD` | Opcional. Si la defines, el seed crea la cuenta de demo `alexabet.villasmil@demo.local` con esa contraseña, para mostrar el portal en la defensa |

5. En **Settings → Networking**, haz clic en **Generate Domain**. Si Railway te
   pide un puerto, escribe `3000`. Copia la URL que te entrega, pégala en
   `NEXTAUTH_URL` y guarda (Railway vuelve a desplegar).
6. Abre la URL y entra con tu usuario. El panel aparecerá **vacío**: es lo
   esperado, porque todavía no se ha ejecutado el ETL.
7. **Cuentas de los trabajadores:** en el panel, menú **Usuarios → Nueva cuenta
   de rendidor**. Ingresa el RUT (los datos salen del maestro de trabajadores) y
   el correo; entrega la contraseña temporal que aparece. El trabajador entra en
   la misma URL, cambia su contraseña y llega a su portal.

---

## Paso 3: Ejecutar el ETL (elige una opción)

### Opción A (recomendada para la defensa): desde tu computador

Así la comisión ve el ETL funcionando en vivo en tu pantalla.

1. En Railway, abre el servicio **Postgres → Variables** y copia el valor de
   **`DATABASE_PUBLIC_URL`**. Usa esa y no `DATABASE_URL`: la interna solo
   funciona dentro de Railway.
2. En tu computador (Python 3.12, ver `etl/.python-version`):

**Windows (PowerShell):**
```powershell
cd sistema-auxiliares-erp\etl
python -m venv .venv            # solo la primera vez
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DATABASE_URL = "postgresql://postgres:XXXX@XXXX.proxy.rlwy.net:12345/railway"
python src\etl_aux_erp.py --una-vez --limpiar-panel
```

**Mac / Linux:**
```bash
cd sistema-auxiliares-erp/etl
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql://postgres:XXXX@XXXX.proxy.rlwy.net:12345/railway"
python src/etl_aux_erp.py --una-vez --limpiar-panel
```

> `--una-vez` hace una sola corrida y termina. Sin esa opción, el ETL queda
> repitiendo la corrida cada hora (como en producción) hasta que lo detengas.

3. Refresca el panel web (botón **Actualizar**): verás **40 documentos** (los
   archivos de `etl/data/demo/`) con sus estados reales, los errores con su
   motivo y un enlace a la regla de la política, las respuestas del ERP y la
   corrida registrada en "Control ETL".

### Opción B: como un servicio más dentro de Railway

Úsala si quieres que todo quede en la nube.

1. **Create → GitHub Repo →** el mismo repositorio.
2. En **Settings → Source → Root Directory**: `etl`
3. En **Settings → Deploy → Custom Start Command**:
   ```
   python src/etl_aux_erp.py --una-vez --limpiar-panel
   ```
4. En **Settings → Deploy → Restart Policy**, elige **Never**. El ETL hace una
   corrida y termina; no es un servidor que deba quedar encendido.
5. En **Variables**: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
6. Opcional: en **Settings → Cron Schedule** escribe `0 * * * *` para que se
   ejecute cada hora, como en producción.

Cada vez que hagas **Deploy** (o se cumpla el horario del cron), el ETL valida
los archivos y actualiza el panel.

---

## Probar todo en tu computador antes (opcional)

```bash
cd sistema-auxiliares-erp/frontend
docker compose up          # base de datos + panel en http://localhost:3000
```
Usuario local: `admin.alexabet@demo.local` / `Demo1234!`. En otra terminal:
```bash
cd sistema-auxiliares-erp/etl
pip install -r requirements.txt
# Windows: $env:DATABASE_URL = "postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
export DATABASE_URL="postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
python src/etl_aux_erp.py --una-vez --limpiar-panel
```

Para probar el código de producción completo (API de Rinde Gastos, MySQL, SFTP
y ERP simulados), sigue la sección "perfil simulado" de `etl/README.md`: debe dar
36 documentos (28 aprobados, 1 pendiente, 7 rechazados) y 29 respuestas del ERP.

---

## Si algo falla

- **El build del panel falla en Railway:** ve a Deployments → el despliegue →
  **Build Logs** y copia el error. Lo más probable es una diferencia de versión
  de alguna dependencia. Para evitarlo, ejecuta `pnpm install` una vez en tu
  computador dentro de `frontend/` y sube el `pnpm-lock.yaml` actualizado.
- **El login vuelve a la pantalla de inicio:** revisa que `NEXTAUTH_URL` sea
  exactamente la URL pública, con `https://` y sin `/` al final.
- **El ETL dice "could not connect":** estás usando `DATABASE_URL` en vez de
  `DATABASE_PUBLIC_URL`, o la copiaste incompleta.
- **El panel no muestra facturas:** el ETL aún no se ha ejecutado contra esa
  base. Sigue el Paso 3.
- **Los fondos o saldos no cuadran (todo "disponible", nada rendido):** los
  fondos descuentan lo rendido usando el RUT que el ETL guarda en cada
  documento. Si la base de Railway se pobló con una versión del ETL anterior a
  ese dato, o el ETL no se ha vuelto a correr desde que se agregaron los
  fondos, lo rendido no descuenta de nadie. La pantalla **Fondos por área**
  lo avisa con un recuadro amarillo. Solución: vuelve a ejecutar el ETL contra
  esa base con `--una-vez --limpiar-panel` (Paso 3, opción A). No borra
  presupuestos, movimientos, cuentas ni datos bancarios.

**¿Cuesta dinero?** Railway entrega créditos de prueba al crear la cuenta;
alcanzan para la demo. Los dos o tres servicios consumen poco.
