// src/middleware.ts
import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  // Si no hay token, redirigir al login con callbackUrl
  if (!token) {
    const signInUrl = new URL("/", req.url);
    signInUrl.searchParams.set(
      "callbackUrl",
      req.nextUrl.pathname + req.nextUrl.search,
    );
    return NextResponse.redirect(signInUrl);
  }

  // Verificar que el email sea del dominio @tvn.cl
  const userEmail = token.email as string;
  if (!userEmail || !userEmail.endsWith("@tvn.cl")) {
    // Redirigir al login con mensaje de error
    const signInUrl = new URL("/", req.url);
    signInUrl.searchParams.set("error", "domain_not_allowed");
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
