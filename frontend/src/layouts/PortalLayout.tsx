// Layout del portal del rendidor: barra superior roja (distinta del menu
// lateral del panel de Contabilidad), navegacion y menu de cuenta. En celular
// la navegacion pasa a una barra inferior fija, al alcance del pulgar.
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import { BookOpen, ChevronDown, FilePlus2, KeyRound, Landmark, LayoutGrid, LogOut } from "lucide-react";
import AuxErpLogo from "@/components/ui/AuxErpLogo";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/portal", nombre: "Mis rendiciones", corto: "Inicio", Icon: LayoutGrid },
  { href: "/portal/nueva", nombre: "Nueva rendición", corto: "Nueva", Icon: FilePlus2 },
  { href: "/portal/cuenta", nombre: "Mis datos", corto: "Mis datos", Icon: Landmark },
  { href: "/portal/politica", nombre: "Política", corto: "Política", Icon: BookOpen },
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
    <div className="min-h-screen bg-background pb-20 sm:pb-0" data-reserva-barra>
      <Head><title>{`${title} · Portal AUX ERP`}</title></Head>
      <header className="fondo-marca sticky top-0 z-30 text-white shadow-lg shadow-red-900/15">
        <div className="trama-lineas pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link href="/portal" className="flex items-center gap-3" aria-label="Inicio del portal">
            <AuxErpLogo size="sm" variante="blanco" className="text-lg" />
            <span className="hidden border-l border-white/25 pl-3 text-[10px] font-bold uppercase tracking-[0.2em] text-white/70 md:block">
              Portal del trabajador
            </span>
          </Link>

          <nav className="ml-2 hidden items-center gap-1 sm:flex" aria-label="Navegación del portal">
            {NAV.map(({ href, nombre: n, Icon }) => {
              const activo = router.pathname === href;
              const esNueva = href === "/portal/nueva";
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={activo ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-all",
                    activo
                      ? "bg-white text-marca shadow-md shadow-black/10"
                      : esNueva
                        ? "bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25"
                        : "text-white/80 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{n}</span>
                </Link>
              );
            })}
          </nav>

          <DropdownMenu>
            <DropdownMenuTrigger className="ml-auto flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-xs font-bold text-marca shadow">{iniciales || "?"}</span>
              <span className="hidden min-w-0 md:block">
                <span className="block max-w-[180px] truncate text-sm font-semibold">{nombre}</span>
                <span className="block text-[11px] text-white/65">Rendidor</span>
              </span>
              <ChevronDown className="h-4 w-4 text-white/70" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-semibold">{nombre}</p>
                <p className="truncate text-xs text-neutral-500">{session?.user?.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push("/portal/cuenta")}>
                <Landmark className="h-4 w-4" /> Mis datos y cuenta bancaria
              </DropdownMenuItem>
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
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-neutral-900 sm:text-3xl">{title}</h1>
            {subtitle && <p className="text-sm text-neutral-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        <div className="animate-subir">{children}</div>
      </main>

      {/* Celular: navegacion inferior */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.15)] backdrop-blur sm:hidden" aria-label="Navegación del portal">
        <div className="grid grid-cols-4">
          {NAV.map(({ href, corto, Icon }) => {
            const activo = router.pathname === href;
            const esNueva = href === "/portal/nueva";
            return (
              <Link key={href} href={href} aria-current={activo ? "page" : undefined}
                className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold", activo ? "text-marca" : "text-neutral-500")}>
                <span className={cn("flex h-9 w-12 items-center justify-center rounded-full transition-colors",
                  esNueva ? "fondo-marca text-white shadow-md shadow-red-300" : activo ? "bg-red-50" : "")}>
                  <Icon className="h-5 w-5" />
                </span>
                {corto}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
