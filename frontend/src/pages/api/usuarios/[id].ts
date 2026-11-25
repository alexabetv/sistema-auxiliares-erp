// PATCH /api/usuarios/:id (solo admin) — body: { accion }
//   "activar" | "desactivar"  -> habilita o bloquea el ingreso (las API del
//                                 portal revisan "activo" en cada peticion)
//   "restablecer"             -> nueva contraseña temporal (se muestra una vez)
import { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";
import { claveTemporal } from "@/lib/clave";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["PATCH"])) return;
  const token = await exigirRol(req, res, ["admin"]);
  if (!token) return;

  const { id } = req.query as { id: string };
  const { accion } = (req.body ?? {}) as { accion?: string };
  const usuario = await prisma.user.findUnique({ where: { id } });
  if (!usuario) return res.status(404).json({ error: "Usuario no encontrado" });
  if (usuario.id === token.id) {
    return res.status(400).json({ error: "No puedes modificar tu propia cuenta desde aquí." });
  }

  if (accion === "activar" || accion === "desactivar") {
    await prisma.user.update({ where: { id }, data: { activo: accion === "activar" } });
    return res.status(200).json({ ok: true });
  }
  if (accion === "restablecer") {
    const temporal = claveTemporal();
    await prisma.user.update({
      where: { id },
      data: { password: await bcrypt.hash(temporal, 10), debeCambiarClave: true },
    });
    return res.status(200).json({ ok: true, claveTemporal: temporal });
  }
  return res.status(400).json({ error: "Acción no válida" });
}
