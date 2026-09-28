# TVN Boilerplate

Plantilla base para aplicaciones internas de TVN. Incluye login con Google OAuth (restringido a cuentas `@tvn.cl`), sidebar con navegacion, y una pagina de ejemplo con componentes Shadcn UI.

## Requisitos

- **Node.js** 18 o superior
- **pnpm** 10 o superior (es el package manager del proyecto, no uses npm ni yarn)

Si no tienes pnpm instalado:

```bash
npm install -g pnpm
```

## Instalacion

```bash
# 1. Clonar el repositorio
git clone <url-del-repositorio>
cd tvn-boilerplate

# 2. Instalar dependencias
pnpm install
```

## Variables de entorno

Crea un archivo `.env` en la raiz del proyecto con estas variables:

```env
# NextAuth
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="un_string_secreto_cualquiera"

# Google OAuth (pide las credenciales al equipo de desarrollo)
GOOGLE_CLIENT_ID="tu_google_client_id"
GOOGLE_CLIENT_SECRET="tu_google_client_secret"

# API Externa TVN (para obtener datos del usuario como el RUT)
API_AUTH_URL="http://192.9.200.146:5016/jwt/auth"
API_USERNAME="tu_usuario_api"
API_PASSWORD="tu_password_api"
API_BASE_URL="http://192.9.200.146:5016"
NEXT_PUBLIC_API_BASE_URL="http://192.9.200.146:5016"
```

**Importante:** El archivo `.env` nunca se sube al repositorio (esta en `.gitignore`). Pide los valores reales al equipo.

## Comandos

```bash
pnpm dev       # Levantar servidor de desarrollo en http://localhost:3000
pnpm build     # Compilar para produccion (usar antes de deployar)
pnpm start     # Levantar el build de produccion
pnpm lint      # Revisar errores de codigo
```

## Como funciona

1. El usuario entra a `http://localhost:3000` y ve la pantalla de login
2. Se autentica con su cuenta Google `@tvn.cl` (otras cuentas son rechazadas)
3. Al autenticarse, el sistema consulta la API externa para obtener su RUT
4. Es redirigido a `/admin` donde ve la pagina de inicio con sidebar

## Stack tecnologico

| Tecnologia | Version | Para que se usa |
|---|---|---|
| Next.js | 15 | Framework principal (usa Pages Router, no App Router) |
| React | 19 | Libreria de UI |
| TypeScript | 5 | Tipado estatico |
| Tailwind CSS | 4 | Estilos (clases utilitarias como `bg-red-500`, `flex`, etc.) |
| Shadcn UI | - | Componentes de interfaz (botones, cards, tablas, modales, etc.) |
| NextAuth.js | 4 | Autenticacion con Google OAuth |
| Sonner | 2 | Notificaciones toast |
| Lucide React | - | Iconos |
| pnpm | 10 | Gestor de paquetes |

## Estructura del proyecto

```
src/
├── components/
│   ├── admin/
│   │   └── Sidebar.tsx          # Menu lateral (agrega tus paginas aca)
│   └── ui/                      # Componentes Shadcn UI (no modificar)
│       ├── alert.tsx
│       ├── avatar.tsx
│       ├── breadcrumb.tsx
│       ├── button.tsx
│       ├── card.tsx
│       ├── dialog.tsx
│       ├── dropdown-menu.tsx
│       ├── input.tsx
│       ├── label.tsx
│       ├── select.tsx
│       ├── separator.tsx
│       ├── sheet.tsx
│       ├── sidebar.tsx
│       ├── skeleton.tsx
│       ├── sonner.tsx
│       ├── table.tsx
│       ├── tooltip.tsx
│       └── TvnLogo.tsx
├── hooks/
│   ├── use-mobile.ts            # Detecta si es pantalla movil
│   └── useSidebarPersistence.ts # Recuerda si el sidebar esta abierto/cerrado
├── layouts/
│   ├── AdminLayout.tsx          # Layout de paginas autenticadas (sidebar + header)
│   └── AuthLayout.tsx           # Layout de la pagina de login
├── lib/
│   ├── apiClient.ts             # Cliente para la API externa (manejo de tokens JWT)
│   ├── externalApi/
│   │   └── getUserByEmail.ts    # Obtiene datos del usuario (RUT) por email
│   └── utils.ts                 # Funcion cn() para combinar clases CSS
├── pages/
│   ├── api/
│   │   └── auth/
│   │       └── [...nextauth].ts # Configuracion de NextAuth (login Google)
│   ├── admin/
│   │   └── index.tsx            # Pagina de inicio (demo de componentes)
│   ├── _app.tsx                 # Wrapper de la app (providers, toaster)
│   ├── _document.tsx            # HTML base
│   └── index.tsx                # Pagina de login
├── styles/
│   └── globals.css              # Estilos globales y variables de tema
├── types/
│   └── next-auth.d.ts           # Tipos extendidos de NextAuth (rut, apiError)
└── middleware.ts                 # Protege rutas /admin (requiere sesion + @tvn.cl)
```

## Como agregar una pagina nueva

1. Crea un archivo en `src/pages/admin/`, por ejemplo `src/pages/admin/usuarios.tsx`:

```tsx
import AdminLayout from "@/layouts/AdminLayout";
import { useSession } from "next-auth/react";
import { useRouter } from "next/router";

export default function UsuariosPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  if (status === "loading") return <p className="text-center mt-10">Cargando...</p>;
  if (!session) {
    if (typeof window !== "undefined") router.push("/");
    return null;
  }

  return (
    <AdminLayout title="Usuarios | Plataforma TVN">
      <h1 className="text-2xl font-bold">Usuarios</h1>
      <p>Tu contenido aqui.</p>
    </AdminLayout>
  );
}
```

2. Agrega el link en el sidebar (`src/components/admin/Sidebar.tsx`), en el array de items del menu:

```tsx
{
  title: "Usuarios",
  url: "/admin/usuarios",
  icon: Users, // importa el icono de lucide-react
}
```

3. Listo. Navega a `http://localhost:3000/admin/usuarios`.

## Como agregar mas componentes Shadcn UI

La pagina `/admin` tiene ejemplos de los componentes ya instalados. Si necesitas mas (ej: checkbox, switch, tabs), revisa el catalogo en [ui.shadcn.com](https://ui.shadcn.com) y copia el codigo del componente a `src/components/ui/`.

## Docker

Tambien puedes levantar el proyecto con Docker:

```bash
docker-compose up -d
```

Esto construye la imagen y levanta la app en el puerto 3000.

## Troubleshooting

**El login no funciona / redirige a una pagina de error**
- Verifica que `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` esten correctos en `.env`
- Verifica que `NEXTAUTH_URL` sea `http://localhost:3000`
- Revisa que la URL de redirect en Google Cloud Console incluya `http://localhost:3000/api/auth/callback/google`

**No aparece el RUT del usuario**
- La API externa puede estar caida. Si ves un alert al entrar, es eso
- Verifica que `API_BASE_URL` y las credenciales de la API esten correctas en `.env`
- Cierra sesion y vuelve a entrar (el RUT se obtiene solo al momento del login)

**Error al hacer `pnpm install`**
- Asegurate de usar pnpm, no npm ni yarn
- Si hay problemas, borra `node_modules` y `.next` y vuelve a instalar:
  ```bash
  rm -rf node_modules .next
  pnpm install
  ```
