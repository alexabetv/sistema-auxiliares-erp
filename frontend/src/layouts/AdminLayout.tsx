import Link from "next/link";
import { useRouter } from "next/router";
import { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import AuxErpLogo from "@/components/ui/AuxErpLogo";
import { BookOpen, KeyRound, LayoutDashboard, LogOut, UserCircle2, Users } from "lucide-react";
import { cn } from "@/lib/utils";

interface AdminLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
  actions?: ReactNode; // botones a la derecha del encabezado
}

const MENU = [
  { name: "Panel", path: "/admin", icon: LayoutDashboard, soloAdmin: false },
  { name: "Usuarios", path: "/admin/usuarios", icon: Users, soloAdmin: true },
  { name: "Políticas", path: "/admin/politicas", icon: BookOpen, soloAdmin: false },
];

export default function AdminLayout({ children, title, subtitle, actions }: AdminLayoutProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const rol = (session?.user as { role?: string } | undefined)?.role;

  return (
    <div className="flex min-h-screen bg-slate-100">
      <aside className="fixed flex h-full w-56 flex-col border-r bg-white shadow-sm">
        <div className="flex items-center justify-center border-b px-4 py-5">
          <AuxErpLogo size="md" />
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navegación principal">
          {MENU.filter((item) => !item.soloAdmin || rol === "admin").map((item) => {
            const activo = router.pathname === item.path;
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                href={item.path}
                aria-current={activo ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all",
                  activo
                    ? "bg-red-600 text-white shadow-md shadow-red-200"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <Icon size={18} />
                {item.name}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t p-3">
          {session?.user && (
            <div className="flex items-center gap-2 px-2 text-xs text-slate-500">
              <UserCircle2 size={16} className="shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-700">{session.user.name ?? session.user.email}</p>
                <p>{rol === "admin" ? "Administrador" : "Consulta"}</p>
              </div>
            </div>
          )}
          <Link
            href="/cambiar-clave"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <KeyRound size={18} />
            Cambiar contraseña
          </Link>
          <button
            onClick={() => signOut({ callbackUrl: "/" })}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600"
          >
            <LogOut size={18} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="ml-56 min-w-0 flex-1 p-5 xl:p-6">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-800">{title}</h1>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>

        <section className="animate-in fade-in duration-500">{children}</section>
      </main>
    </div>
  );
}
