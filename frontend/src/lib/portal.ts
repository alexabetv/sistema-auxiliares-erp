// src/lib/portal.ts — acceso de un rendidor a sus propios datos.
// El RUT sale SIEMPRE de la base (cuenta del usuario), nunca de la peticion:
// asi un rendidor no puede pedir documentos de otra persona.
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol } from "@/lib/auth";

export async function exigirRendidor(req: NextApiRequest, res: NextApiResponse) {
  const token = await exigirRol(req, res, ["rendidor"]);
  if (!token) return null;
  const usuario = await prisma.user.findUnique({
    where: { id: token.id as string },
    include: { trabajador: true },
  });
  // Cuenta desactivada despues de iniciar sesion, o sin trabajador asociado
  if (!usuario || !usuario.activo || !usuario.rut || !usuario.trabajador) {
    res.status(403).json({ error: "Tu cuenta no está habilitada. Contacta a Contabilidad." });
    return null;
  }
  return { usuario, trabajador: usuario.trabajador, rut: usuario.rut };
}
