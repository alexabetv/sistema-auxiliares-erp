# Cómo desplegar este proyecto en internet (sin saber de servidores)

Vamos a usar **Railway** (railway.com). Es una plataforma donde conectas tu código
y ellos se encargan del servidor, la base de datos y te dan un link público
(`algo.up.railway.app`). Tiene un plan gratuito de prueba con créditos, suficiente
para una demo de tesis.

No vamos a tocar la terminal de ningún servidor ni configurar nada de Linux: todo
se hace haciendo clic en su página web.

---

## Paso 0: Requisitos antes de empezar

Necesitas que tu proyecto esté en **GitHub** (Railway se conecta a GitHub para
desplegar). Si nunca has usado Git/GitHub:

1. Crea una cuenta gratis en [github.com](https://github.com)
2. Instala [GitHub Desktop](https://desktop.github.com/) (tiene interfaz visual,
   no requiere usar comandos)
3. Abre GitHub Desktop → "Add Local Repository" → selecciona la carpeta
   `Tesis-Auxiliares-ERP` en tu computador
4. Si te pide "crear un repositorio", acepta
5. Haz clic en "Publish repository" (puedes dejarlo como **privado**, no hace
   falta que sea público)

**Importante:** antes de publicar, verifica que el archivo `.gitignore` dentro de
`frontend/` exista (ya viene incluido) — eso evita que subas sin querer el archivo
`.env` con secretos. Si en algún momento ves que GitHub Desktop quiere subir un
archivo llamado `.env` o `config.yaml` con contraseñas reales, detente y avísame.

---

## Paso 1: Crear cuenta en Railway

1. Ve a [railway.com](https://railway.com) → "Login" → entra con tu cuenta de GitHub
2. Railway te pedirá autorizar el acceso a tus repositorios — acepta

---

## Paso 2: Crear el proyecto y la base de datos

1. En el dashboard de Railway, clic en **"New Project"**
2. Elige **"Provision PostgreSQL"** (esto crea la base de datos, sin configurar nada)
3. Dentro del mismo proyecto, clic en **"New"** → **"GitHub Repo"** → elige tu
   repositorio `Tesis-Auxiliares-ERP`
4. Railway va a intentar desplegar la raíz del repositorio, pero el proyecto real
   está en la subcarpeta `frontend`. En el servicio que acaba de crear, ve a
   **Settings → Root Directory** y escribe:
   ```
   sistema-auxiliares-erp/frontend
   ```
   (ajusta la ruta según cómo quedó tu carpeta dentro del repositorio)

---

## Paso 3: Configurar las variables de entorno

En el servicio del frontend (no en el de la base de datos), ve a la pestaña
**"Variables"** y agrega:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Clic en "Add Reference" → elige la variable `DATABASE_URL` de tu servicio Postgres (Railway la conecta automáticamente) |
| `NEXTAUTH_URL` | La URL pública que te dio Railway, ej: `https://tu-app.up.railway.app` (la ves en Settings → Networking → "Generate Domain" si aún no la tienes) |
| `NEXTAUTH_SECRET` | Un texto aleatorio largo. Puedes usar el mismo que ya está en tu `.env` local, o generar uno nuevo en [este generador](https://generate-secret.vercel.app/32) |
| `SEED_ADMIN_EMAIL` | `admin@demo.local` (o el correo que prefieras) |
| `SEED_ADMIN_PASSWORD` | Una contraseña a tu elección |
| `SEED_ADMIN_NAME` | `Administrador Demo` |

---

## Paso 4: Configurar cómo arranca la app

Railway detecta automáticamente que es un proyecto Next.js y sabe instalar
dependencias y compilarlo. Solo falta decirle que, antes de arrancar, cree las
tablas y cargue los datos ficticios:

1. Ve a **Settings → Deploy**
2. En **"Custom Start Command"** escribe:
   ```
   npx prisma migrate deploy && npx prisma db seed && npm run start
   ```
3. Guarda. Railway va a volver a desplegar automáticamente.

---

## Paso 5: Generar tu dominio público

1. Ve a **Settings → Networking**
2. Clic en **"Generate Domain"**
3. Te va a dar un link tipo `https://tesis-auxiliares-erp-production.up.railway.app`
4. Ese es el link que puedes mostrar en tu defensa de tesis — funciona desde
   cualquier computador o celular con internet, no necesitas tener tu PC prendido.

---

## Paso 6: Probarlo

1. Abre el link que te dio Railway
2. Inicia sesión con el correo y contraseña que pusiste en `SEED_ADMIN_EMAIL` /
   `SEED_ADMIN_PASSWORD`
3. Deberías ver el panel con las facturas ficticias ya cargadas

Si algo falla, en Railway ve a la pestaña **"Deployments" → el despliegue más
reciente → "View Logs"**: ahí aparece el error exacto. Cópialo y lo revisamos.

---

## Preguntas frecuentes

**¿Esto cuesta dinero?**
Railway da créditos gratis al crear la cuenta, suficientes para una demo. Si se
acaban, te pide una tarjeta para seguir (plan desde ~5 USD/mes). Para el día de
tu defensa de tesis, el plan gratuito alcanza de sobra.

**¿Y el ETL en Python (`etl/`)? ¿También hay que desplegarlo?**
No es necesario para la demo. El panel web ya muestra los datos como si el ETL
ya hubiera corrido (eso es justamente lo que hace `prisma db seed`). Si quieres
mostrar el ETL funcionando en vivo durante la defensa, lo más simple es correrlo
desde tu propio computador (`python src/generar_datos_demo.py`) apuntando a la
base de datos de Railway — para eso, copia el valor de `DATABASE_URL` desde
Railway (pestaña del servicio Postgres → "Connect") y pégalo como variable de
entorno en tu computador antes de correr el script.

**¿Puedo seguir trabajando en el proyecto localmente y que se actualice solo?**
Sí. Cada vez que subas cambios a GitHub (con GitHub Desktop: "Commit" +
"Push"), Railway detecta el cambio y vuelve a desplegar automáticamente.
EOF
echo listo