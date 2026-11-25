// src/pages/index.tsx — Login real (usuario/contraseña vía NextAuth + Prisma)
import { useState, FormEvent } from "react";
import { useRouter } from "next/router";
import { signIn } from "next-auth/react";
import AuthLayout from "@/layouts/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuxErpLogo from "@/components/ui/AuxErpLogo";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCargando(true);
    setError(null);

    const res = await signIn("credentials", {
      redirect: false,
      email,
      password,
    });

    setCargando(false);

    if (res?.error) {
      setError(
        res.error === "CuentaDesactivada"
          ? "Tu cuenta está desactivada. Pide al administrador que la reactive."
          : "Correo o contraseña incorrectos.",
      );
      return;
    }

    // Solo rutas internas (evita redirecciones a otros sitios). El middleware
    // lleva a cada rol a su seccion: panel (/admin) o portal (/portal).
    const destino = router.query.callbackUrl as string | undefined;
    router.push(destino && destino.startsWith("/") && !destino.startsWith("//") ? destino : "/admin");
  };

  return (
    <AuthLayout>
      <div className="w-full lg:grid lg:min-h-screen lg:grid-cols-2">
        {/* Columna izquierda: Branding (Solo Desktop) */}
        <div className="hidden lg:flex items-center justify-center bg-muted h-screen">
          <div className="flex flex-col items-center space-y-4">
            <AuxErpLogo size="lg" />
            <p className="text-sm text-gray-500 font-medium">
              Rendiciones de gastos de Empresa Demo S.A. (datos ficticios)
            </p>
          </div>
        </div>

        {/* Columna derecha: Formulario */}
        <div className="flex items-center justify-center h-screen p-8 bg-white">
          <form onSubmit={handleSubmit} className="w-full max-w-md space-y-6">
            <div className="space-y-2 text-center">
              <h1 className="text-3xl font-bold tracking-tight">Iniciar sesión</h1>
              <p className="text-muted-foreground">
                Contabilidad: panel de gestión · Trabajadores: portal de rendiciones
              </p>
              <span className="inline-block mt-1 px-2 py-0.5 bg-blue-100 text-blue-700 text-xs font-semibold rounded">
                Entorno de demostración — datos ficticios
              </span>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="email">Correo</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="nombre.apellido@demo.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="password">Contraseña</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="destructive"
              className="w-full h-12 text-base font-semibold"
              disabled={cargando}
            >
              {cargando ? "Ingresando..." : "Ingresar"}
            </Button>

            <p className="text-xs text-gray-400 text-center">
              Ingresa con el correo de la empresa. Si es tu primer ingreso, usa la contraseña temporal que te entregó Contabilidad.
            </p>

            <footer className="pt-4 text-xs text-gray-400 text-center">
              © {new Date().getFullYear()} Proyecto de título — Demo
            </footer>
          </form>
        </div>
      </div>
    </AuthLayout>
  );
}
