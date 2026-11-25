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

## Paso 0: Subir el proyecto a GitHub

1. Copia esta versión corregida del proyecto sobre la carpeta de tu repositorio
   (reemplaza los archivos).
2. Antes de hacer commit, revisa con GitHub Desktop que **no** aparezcan:
   `frontend/.env`, `etl/config/config.local.yaml`, `etl/data/entrada/`,
   `etl/data/salida/`. Ya están en `.gitignore`.
3. **Sí** deben subirse: `etl/config/config.yaml` (ya no tiene contraseñas),
   `etl/data/demo/` y `etl/data/maestros/`.
4. Haz "Commit" y luego "Push".

> Si alguna vez subiste a GitHub `config.yaml` con credenciales reales de TVN,
> esas credenciales siguen en el historial de git. Avísale a TVN para que las
> cambien, o crea un repositorio nuevo desde cero con esta versión.

---

## Paso 1: Crear el proyecto y la base de datos

1. Entra a [railway.com](https://railway.com) con tu cuenta de GitHub.
2. Haz clic en **New Project → Deploy PostgreSQL**. Esto crea un servicio llamado `Postgres`.

---

## Paso 2: Desplegar el panel web

1. En el mismo proyecto: **Create → GitHub Repo →** elige tu repositorio.
2. En el servicio nuevo, ve a **Settings → Source → Root Directory** y escribe la
   ruta de la carpeta del frontend dentro del repositorio, por ejemplo:
   ```
   sistema-auxiliares-erp/frontend
   ```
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
| `NEXTAUTH_SECRET` | Un texto aleatorio largo (puedes generarlo en <https://generate-secret.vercel.app/32>) |
| `SEED_ADMIN_EMAIL` | `admin@demo.local` |
| `SEED_ADMIN_PASSWORD` | La contraseña que usarás en la demo |
| `SEED_ADMIN_NAME` | `Administrador Demo` |

5. En **Settings → Networking**, haz clic en **Generate Domain**. Si Railway te
   pide un puerto, escribe `3000`. Copia la URL que te entrega, pégala en
   `NEXTAUTH_URL` y guarda (Railway vuelve a desplegar).
6. Abre la URL y entra con tu usuario. El panel aparecerá **vacío**: es lo
   esperado, porque todavía no se ha ejecutado el ETL.

---

## Paso 3: Ejecutar el ETL (elige una opción)

### Opción A (recomendada para la defensa): desde tu computador

Así la comisión ve el ETL funcionando en vivo en tu pantalla.

1. En Railway, abre el servicio **Postgres → Variables** y copia el valor de
   **`DATABASE_PUBLIC_URL`**. Usa esa y no `DATABASE_URL`: la interna solo
   funciona dentro de Railway.
2. En tu computador (necesitas Python 3.10 o superior):

**Windows (PowerShell):**
```powershell
cd sistema-auxiliares-erp\etl
pip install -r requirements.txt
$env:DATABASE_URL = "postgresql://postgres:XXXX@XXXX.proxy.rlwy.net:12345/railway"
python src\etl_aux_erp.py --limpiar-panel
```

**Mac / Linux:**
```bash
cd sistema-auxiliares-erp/etl
pip install -r requirements.txt
export DATABASE_URL="postgresql://postgres:XXXX@XXXX.proxy.rlwy.net:12345/railway"
python src/etl_aux_erp.py --limpiar-panel
```

3. Refresca el panel web (botón **Actualizar**): verás 40 documentos con sus
   estados reales, los errores con su motivo, las respuestas del ERP y la corrida
   registrada en "Control ETL".

### Opción B: como un servicio más dentro de Railway

Úsala si quieres que todo quede en la nube.

1. **Create → GitHub Repo →** el mismo repositorio.
2. En **Settings → Source → Root Directory**: `sistema-auxiliares-erp/etl`
3. En **Settings → Deploy → Custom Start Command**:
   ```
   python src/etl_aux_erp.py --limpiar-panel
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
En otra terminal:
```bash
cd sistema-auxiliares-erp/etl
pip install -r requirements.txt
# Windows: $env:DATABASE_URL = "postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
export DATABASE_URL="postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
python src/etl_aux_erp.py --limpiar-panel
```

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

**¿Cuesta dinero?** Railway entrega créditos de prueba al crear la cuenta;
alcanzan para la demo. Los dos o tres servicios consumen poco.
