// src/middleware.ts
// Cada rol tiene su seccion:
//   admin / viewer -> /admin/*   (panel; /admin/usuarios solo admin)
//   rendidor       -> /portal/*  (solo sus rendiciones)
// Con una contraseña temporal se exige pasar primero por /cambiar-clave.
// Las API validan el rol por su cuenta (src/lib/auth.ts): esto es solo navegacion.
import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

const inicioDe = (rol?: string) => (rol === "rendidor" ? "/portal" : "/admin");

export async function middleware(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  const { pathname, search } = req.nextUrl;
  const ir = (ruta: string) => NextResponse.redirect(new URL(ruta, req.url));

  // Login: si ya hay sesion, directo a su seccion
  if (pathname === "/") return token ? ir(inicioDe(token.role)) : NextResponse.next();

  if (!token) {
    const login = new URL("/", req.url);
    login.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(login);
  }

  if (token.debeCambiarClave && pathname !== "/cambiar-clave") return ir("/cambiar-clave");

  const esRendidor = token.role === "rendidor";
  if (pathname.startsWith("/admin") && esRendidor) return ir("/portal");
  if (pathname.startsWith("/portal") && !esRendidor) return ir("/admin");
  if (pathname.startsWith("/admin/usuarios") && token.role !== "admin") return ir("/admin");

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/admin", "/admin/:path*", "/portal", "/portal/:path*", "/cambiar-clave"],
};
