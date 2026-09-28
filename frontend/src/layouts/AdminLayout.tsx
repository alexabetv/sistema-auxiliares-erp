import Link from "next/link";
import { useRouter } from "next/router";
import { ReactNode } from "react";
import { 
  LayoutDashboard, 
  FileText, 
  AlertTriangle, 
  Settings, 
  LogOut 
} from "lucide-react";

interface AdminLayoutProps {
  children: ReactNode;
  title: string;
}

export default function AdminLayout({ children, title }: AdminLayoutProps) {
  const router = useRouter();

  const menu = [
    { name: "Dashboard", path: "/admin", icon: LayoutDashboard },
    { name: "Facturas", path: "/admin/facturas", icon: FileText },
    { name: "Errores", path: "/admin/errores", icon: AlertTriangle },
    { name: "Control ETL", path: "/admin/control", icon: Settings },
  ];

  // MAQUETA: reemplaza signOut de next-auth
  const handleSignOut = () => {
    router.push("/");
  };

  return (
    <div className="flex min-h-screen bg-slate-100">
      <aside className="w-64 bg-white border-r shadow-sm flex flex-col fixed h-full">
        <div className="p-6 border-b flex items-center justify-center">
          <img src="/tvn-logo-full.png" alt="TVN Logo" className="h-10 object-contain" />
        </div>

        <nav className="flex-1 p-4 space-y-2">
          {menu.map((item) => {
            const isActive = router.pathname === item.path;
            const Icon = item.icon;
            return (
              <Link key={item.path} href={item.path} passHref>
                <div
                  className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer font-semibold transition-all ${
                    isActive
                      ? "bg-red-600 text-white shadow-md shadow-red-200"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon size={20} />
                  {item.name}
                </div>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t">
          <button
            onClick={handleSignOut}
            className="flex items-center gap-3 w-full p-3 text-slate-600 font-semibold hover:bg-red-50 hover:text-red-600 rounded-lg transition-colors"
          >
            <LogOut size={20} />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      <main className="flex-1 ml-64 p-8">
        <header className="flex items-center justify-between mb-8 bg-white p-5 rounded-xl shadow-sm border border-slate-200">
          <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-slate-500 hidden md:block">
              Sistema de Gestión Contable
            </span>
            <img src="/tvn-logo.png" alt="TVN Icon" className="h-8 w-auto" />
          </div>
        </header>

        <section className="animate-in fade-in duration-500">
          {children}
        </section>
      </main>
    </div>
  );
}