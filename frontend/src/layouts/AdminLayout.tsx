// Layout del panel de Contabilidad (admin / viewer).
// Escritorio: menu lateral rojo fijo. Celular y tablet: barra superior roja
// con un boton que abre el mismo menu como panel deslizante (antes el menu
// quedaba fijo y aplastaba el contenido en pantallas chicas).
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { ReactNode, useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import AuxErpLogo from "@/components/ui/AuxErpLogo";
import { BookOpen, KeyRound, LayoutDashboard, LogOut, Menu, PiggyBank, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface AdminLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
  actions?: ReactNode; // botones a la derecha del encabezado
}

const MENU = [
  { name: "Rendiciones", detalle: "Validación y ERP", path: "/admin", icon: LayoutDashboard, soloAdmin: false },
  { name: "Fondos por área", detalle: "Presupuestos y saldos", path: "/admin/fondos", icon: PiggyBank, soloAdmin: false },
  { name: "Usuarios", detalle: "Cuentas de rendidores", path: "/admin/usuarios", icon: Users, soloAdmin: true },
  { name: "Políticas", detalle: "Reglas de rendición", path: "/admin/politicas", icon: BookOpen, soloAdmin: false },
];

const iniciales = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export default function AdminLayout({ children, title, subtitle, actions }: AdminLayoutProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const rol = (session?.user as { role?: string } | undefined)?.role;
  const nombre = session?.user?.name ?? session?.user?.email ?? "";
  const [abierto, setAbierto] = useState(false);

  // Cerrar el menu movil al navegar y con Escape
  useEffect(() => {
    const cerrar = () => setAbierto(false);
    router.events.on("routeChangeStart", cerrar);
    return () => router.events.off("routeChangeStart", cerrar);
  }, [router.events]);
  useEffect(() => {
    if (!abierto) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", f);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", f); document.body.style.overflow = ""; };
  }, [abierto]);

  const menu = (
    <div className="fondo-marca relative flex h-full flex-col overflow-hidden text-white">
      <div className="trama-lineas pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative flex items-center justify-between px-5 pb-5 pt-6">
        <Link href="/admin" aria-label="Inicio del panel"><AuxErpLogo size="md" variante="blanco" /></Link>
        <button onClick={() => setAbierto(false)} className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 lg:hidden" aria-label="Cerrar menú">
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="relative px-6 pb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/55">Contabilidad</p>

      <nav className="relative flex-1 space-y-1 px-3" aria-label="Navegación principal">
        {MENU.filter((item) => !item.soloAdmin || rol === "admin").map((item) => {
          const activo = router.pathname === item.path;
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              href={item.path}
              aria-current={activo ? "page" : undefined}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all",
                activo ? "bg-white text-marca shadow-lg shadow-black/15" : "text-white/85 hover:bg-white/10 hover:text-white",
              )}
            >
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors",
                activo ? "bg-marca text-white" : "bg-white/10 group-hover:bg-white/20")}>
                <Icon size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-tight">{item.name}</span>
                <span className={cn("block truncate text-[11px]", activo ? "text-neutral-500" : "text-white/55")}>{item.detalle}</span>
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="relative m-3 space-y-1 rounded-2xl bg-black/15 p-3 backdrop-blur-sm">
        {session?.user && (
          <div className="flex items-center gap-3 px-1 pb-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-marca">{iniciales(nombre) || "?"}</span>
            <div className="min-w-0 text-xs">
              <p className="truncate font-semibold text-white">{nombre}</p>
              <p className="text-white/60">{rol === "admin" ? "Administrador" : "Consulta"}</p>
            </div>
          </div>
        )}
        <Link href="/cambiar-clave" className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white">
          <KeyRound size={15} /> Cambiar contraseña
        </Link>
        <button onClick={() => signOut({ callbackUrl: "/" })} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white">
          <LogOut size={15} /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background" data-reserva-barra>
      <Head><title>{`${title} · AUX ERP`}</title></Head>

      {/* Escritorio: menu fijo */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 shadow-xl shadow-red-900/10 lg:block">{menu}</aside>

      {/* Celular / tablet: barra superior y menu deslizante */}
      <header className="fondo-marca sticky top-0 z-30 flex h-14 items-center gap-3 px-4 text-white shadow-md lg:hidden">
        <button onClick={() => setAbierto(true)} className="-ml-1 rounded-lg p-1.5 hover:bg-white/10" aria-label="Abrir menú" aria-expanded={abierto}>
          <Menu className="h-5 w-5" />
        </button>
        <AuxErpLogo size="sm" variante="blanco" className="text-base" />
        <span className="ml-auto truncate text-xs font-medium text-white/75">{title}</span>
      </header>
      <div className={cn("fixed inset-0 z-40 lg:hidden", abierto ? "pointer-events-auto" : "pointer-events-none")} aria-hidden={!abierto}>
        <div className={cn("absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-300", abierto ? "opacity-100" : "opacity-0")} onClick={() => setAbierto(false)} />
        <aside className={cn("absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-2xl transition-transform duration-300 ease-out", abierto ? "translate-x-0" : "-translate-x-full")}>
          {menu}
        </aside>
      </div>

      <main className="min-w-0 px-4 py-4 sm:px-5 lg:ml-64 lg:px-7 lg:py-6">
        <header className="tarjeta relative mb-5 flex flex-wrap items-center justify-between gap-3 overflow-hidden px-5 py-4">
          <span className="absolute inset-y-0 left-0 w-1.5 bg-marca" />
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-marca">Panel de Contabilidad</p>
            <h1 className="font-display text-xl font-extrabold text-neutral-900 sm:text-2xl">{title}</h1>
            {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>

        <section className="animate-subir">{children}</section>
      </main>
    </div>
  );
}
