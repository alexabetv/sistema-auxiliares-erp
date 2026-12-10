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
docker compose up
```

Esto levanta PostgreSQL, aplica las migraciones de Prisma, crea el usuario demo
y deja la app en http://localhost:3000 (administrador `admin@auxerp.cl` / `admin123`, trabajador `trabajador@auxerp.cl` / `trabajador123`).

El panel parte **vacío**. Las facturas, errores, respuestas del ERP y el
historial de corridas los publica el ETL con el resultado real de la
validacion (ver `../etl/README.md`):

```bash
cd ../etl
pip install -r requirements.txt
export DATABASE_URL="postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp"
python src/etl_aux_erp.py --limpiar-panel
```

Para detenerlo: `docker compose down` (agrega `-v` para borrar los datos).

## Como levantarlo SIN Docker

```bash
cd frontend
cp .env.example .env          # y ajusta DATABASE_URL a tu Postgres
pnpm install
pnpm prisma generate          # Prisma 7 no lo hace automaticamente
pnpm prisma migrate deploy
pnpm prisma db seed
pnpm dev
```

## Variables de entorno

| Variable | Para que sirve |
|---|---|
| `DATABASE_URL` | Conexion a PostgreSQL |
| `NEXTAUTH_URL` | URL publica donde corre la app |
| `NEXTAUTH_SECRET` | Clave para firmar las sesiones (`openssl rand -base64 32`) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | Usuario de prueba que crea el seed |

## Prisma 7: donde esta cada cosa

| Que | Donde |
|---|---|
| URL de conexion para el CLI y comando del seed | `prisma.config.ts` |
| Conexion de la app (driver adapter `@prisma/adapter-pg`) | `src/lib/prisma.ts` |
| Cliente generado (no se sube a git) | `src/generated/prisma/` (se crea con `pnpm prisma generate`) |

## Stack tecnologico

| Tecnologia | Para que se usa |
|---|---|
| Next.js 15 (Pages Router) | Framework principal |
| React 19 + TypeScript | UI |
| Tailwind CSS 4 + Shadcn UI | Estilos y componentes |
| NextAuth.js (Credentials) | Login con correo/contraseña |
| Prisma 7 + PostgreSQL | Base de datos |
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
├── seed.ts                         # Usuario demo (los datos los publica el ETL)
└── migrations/                     # Historial de cambios a la BD
```

## Para agregar un usuario mas

Edita `prisma/seed.ts` y agrega otro `prisma.user.upsert(...)`, o conectate a la base
de datos y usa un hash de bcrypt para la contraseña.
