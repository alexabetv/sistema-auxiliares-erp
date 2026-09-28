// src/pages/index.tsx — VERSIÓN MAQUETA (sin next-auth)
// Redirige directamente a /admin sin pasar por autenticación

import { useEffect } from "react";
import { useRouter } from "next/router";
import AuthLayout from "@/layouts/AuthLayout";
import { Button } from "@/components/ui/button";
import TvnLogo from "@/components/ui/TvnLogo";

export default function Login() {
  const router = useRouter();

  const handleEntrar = () => {
    router.push("/admin");
  };

  return (
    <AuthLayout>
      <div className="w-full lg:grid lg:min-h-screen lg:grid-cols-2">
        {/* Columna izquierda: Branding (Solo Desktop) */}
        <div className="hidden lg:flex items-center justify-center bg-muted h-screen">
          <div className="flex flex-col items-center space-y-4">
            <TvnLogo width={200} />
            <p className="text-sm text-gray-500 font-medium">Plataforma interna TVN</p>
          </div>
        </div>

        {/* Columna derecha: Formulario */}
        <div className="flex items-center justify-center h-screen p-8 bg-white">
          <div className="w-full max-w-md text-center space-y-6">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold tracking-tight">Iniciar sesión</h1>
              <p className="text-muted-foreground">
                Bienvenido a la plataforma interna de gestión de facturas y procesos contables TVN
              </p>
              {/* Badge que indica que es maqueta */}
              <span className="inline-block mt-1 px-2 py-0.5 bg-yellow-100 text-yellow-700 text-xs font-semibold rounded">
                MODO MAQUETA — sin autenticación real
              </span>
            </div>

            <Button
              variant="destructive"
              className="w-full h-12 flex items-center justify-center gap-3 text-base font-semibold transition-all"
              onClick={handleEntrar}
            >
              <svg
                fill="currentColor"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 50 50"
                width="20px"
                height="20px"
              >
                <path d="M 25.996094 48 C 13.3125 48 2.992188 37.683594 2.992188 25 C 2.992188 12.316406 13.3125 2 25.996094 2 C 31.742188 2 37.242188 4.128906 41.488281 7.996094 L 42.261719 8.703125 L 34.675781 16.289063 L 33.972656 15.6875 C 31.746094 13.78125 28.914063 12.730469 25.996094 12.730469 C 19.230469 12.730469 13.722656 18.234375 13.722656 25 C 13.722656 31.765625 19.230469 37.269531 25.996094 37.269531 C 30.875 37.269531 34.730469 34.777344 36.546875 30.53125 L 24.996094 30.53125 L 24.996094 20.175781 L 47.546875 20.207031 L 47.714844 21 C 48.890625 26.582031 47.949219 34.792969 43.183594 40.667969 C 39.238281 45.53125 33.457031 48 25.996094 48 Z" />
              </svg>
              Entrar con credenciales/gmail TVN
            </Button>

            <footer className="pt-8 text-xs text-gray-400">
              © {new Date().getFullYear()} TVN Chile - Todos los derechos reservados
            </footer>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
}