// Layout del portal del rendidor: barra superior (distinta del menu lateral
// del panel de Contabilidad), navegacion y menu de cuenta.
import Link from "next/link";
import { useRouter } from "next/router";
import { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import { BookOpen, ChevronDown, FilePlus2, KeyRound, LayoutGrid, LogOut } from "lucide-react";
import AuxErpLogo from "@/components/ui/AuxErpLogo";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/portal", nombre: "Mis rendiciones", Icon: LayoutGrid },
  { href: "/portal/nueva", nombre: "Nueva rendición", Icon: FilePlus2 },
  { href: "/portal/politica", nombre: "Política", Icon: BookOpen },
];

export default function PortalLayout({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const nombre = session?.user?.name ?? "";
  const iniciales = nombre.split(" ").slice(0, 2).map((p) => p[0]).join("").toUpperCase();

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link href="/portal" className="flex items-center gap-3" aria-label="Inicio del portal">
            <AuxErpLogo size="sm" className="text-lg" />
            <span className="hidden border-l pl-3 text-xs font-semibold uppercase tracking-widest text-slate-400 md:block">
              Portal del trabajador
            </span>
          </Link>

          <nav className="ml-2 flex items-center gap-1" aria-label="Navegación del portal">
            {NAV.map(({ href, nombre: n, Icon }) => {
              const activo = router.pathname === href;
              const esNueva = href === "/portal/nueva";
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={activo ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
                    esNueva
                      ? activo ? "bg-red-700 text-white" : "bg-red-600 text-white shadow-sm shadow-red-200 hover:bg-red-700"
                      : activo ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{n}</span>
                </Link>
              );
            })}
          </nav>

          <DropdownMenu>
            <DropdownMenuTrigger className="ml-auto flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-white">{iniciales || "?"}</span>
              <span className="hidden min-w-0 md:block">
                <span className="block max-w-[180px] truncate text-sm font-semibold text-slate-800">{nombre}</span>
                <span className="block text-[11px] text-slate-400">Rendidor</span>
              </span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-semibold">{nombre}</p>
                <p className="truncate text-xs text-slate-500">{session?.user?.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push("/cambiar-clave")}>
                <KeyRound className="h-4 w-4" /> Cambiar contraseña
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => signOut({ callbackUrl: "/" })} className="text-red-600 focus:text-red-700">
                <LogOut className="h-4 w-4" /> Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
        <div className="animate-in fade-in duration-300">{children}</div>
      </main>
    </div>
  );
}
