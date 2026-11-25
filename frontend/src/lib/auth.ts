// src/lib/auth.ts
// Control de acceso de las API. Cada endpoint declara que roles lo pueden usar;
// la sesion (JWT de NextAuth) trae id, role y rut del usuario.
//
//   admin    -> panel completo + gestion de usuarios
//   viewer   -> panel de consulta (sin cambiar estados)
//   rendidor -> solo el portal, y solo sus propios documentos (por RUT)
import type { NextApiRequest, NextApiResponse } from "next";
import { getToken, JWT } from "next-auth/jwt";

export type Rol = "admin" | "viewer" | "rendidor";
export const ROLES_PANEL: Rol[] = ["admin", "viewer"];

export async function sesion(req: NextApiRequest): Promise<JWT | null> {
  return getToken({ req, secret: process.env.NEXTAUTH_SECRET });
}

/**
 * Devuelve el token si el usuario tiene uno de los roles; si no, responde
 * 401 (sin sesion) o 403 (rol no permitido) y devuelve null.
 */
export async function exigirRol(req: NextApiRequest, res: NextApiResponse, roles: Rol[]): Promise<JWT | null> {
  const token = await sesion(req);
  if (!token) {
    res.status(401).json({ error: "No autenticado" });
    return null;
  }
  if (!roles.includes(token.role as Rol)) {
    res.status(403).json({ error: "No tienes permiso para esta acción" });
    return null;
  }
  return token;
}

export function metodo(req: NextApiRequest, res: NextApiResponse, permitidos: string[]) {
  if (permitidos.includes(req.method ?? "")) return true;
  res.setHeader("Allow", permitidos.join(", "));
  res.status(405).json({ error: "Método no permitido" });
  return false;
}
