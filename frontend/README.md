# Sistema Auxiliares ERP — Frontend

Panel web de gestion de facturas y procesos contables. Login real (usuario/contraseña)
y datos conectados a una base de datos PostgreSQL. **Esta version usa datos 100%
ficticios**, pensada para demostracion y defensa de tesis.

## Requisitos

- **Docker Desktop** instalado (asi no necesitas instalar Node, pnpm ni Postgres por separado)

Si prefieres correrlo sin Docker tambien puedes, pero necesitas Node.js 18+, pnpm 10+
y un PostgreSQL propio corriendo en tu maquina.

## Como levantarlo en tu computador (con Docker, recomendado)

```bash
cd frontend
docker-compose up
```

Esto hace TODO automaticamente:
1. Levanta una base de datos PostgreSQL vacia.
2. Crea las tablas (migraciones de Prisma).
3. Llena la base de datos con datos ficticios (`pnpm prisma db seed`).
4. Levanta la app en http://localhost:3000

La primera vez puede tardar 1-2 minutos (descarga imagenes de Docker e instala dependencias).

**Usuario de prueba para iniciar sesion** (definido en `.env`):
- Correo: `admin@demo.local`
- Contraseña: `Demo1234!`

Para detenerlo: `Ctrl+C` y luego `docker-compose down` (si quieres borrar tambien los
datos guardados, usa `docker-compose down -v`).

## Como levantarlo SIN Docker

```bash
cd frontend
pnpm install
# Asegurate de tener un Postgres corriendo y actualiza DATABASE_URL en .env
npx prisma migrate deploy
pnpm prisma db seed
pnpm dev
```

## Variables de entorno (.env)

Ya viene un `.env` de ejemplo listo para usar con Docker. Si despliegas en otro lugar
(ver `../DEPLOY.md`), solo necesitas cambiar `DATABASE_URL` y `NEXTAUTH_URL`.

| Variable | Para que sirve |
|---|---|
| `DATABASE_URL` | Conexion a PostgreSQL |
| `NEXTAUTH_URL` | URL publica donde corre la app |
| `NEXTAUTH_SECRET` | Clave para firmar las sesiones (genera una con `openssl rand -base64 32`) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | Usuario de prueba que crea el seed |

## Stack tecnologico

| Tecnologia | Para que se usa |
|---|---|
| Next.js 15 (Pages Router) | Framework principal |
| React 19 + TypeScript | UI |
| Tailwind CSS 4 + Shadcn UI | Estilos y componentes |
| NextAuth.js (Credentials) | Login con correo/contraseña |
| Prisma + PostgreSQL | Base de datos |
| Docker + docker-compose | Entorno reproducible |

## Estructura relevante

```
src/
├── pages/
│   ├── api/
│   │   ├── auth/[...nextauth].ts   # Login
│   │   ├── facturas/               # CRUD de facturas
│   │   ├── errores/                # Errores del ETL
│   │   ├── respuestas/             # Respuestas del ERP
│   │   └── control/                # Historial de corridas ETL
│   ├── admin/index.tsx             # Dashboard (todas las pestañas)
│   └── index.tsx                   # Login
├── lib/prisma.ts                   # Cliente de base de datos
└── middleware.ts                   # Protege /admin/*
prisma/
├── schema.prisma                   # Modelos de datos
├── seed.ts                         # Datos ficticios
└── migrations/                     # Historial de cambios a la BD
```

## Para agregar un usuario mas

Edita `prisma/seed.ts` y agrega otro `prisma.user.upsert(...)`, o conectate a la base
de datos y usa un hash de bcrypt para la contraseña.
