// POST /api/cuenta/clave — el usuario con sesion cambia su propia contraseña.
// body: { actual, nueva }. Exige la actual (o la temporal) y los requisitos.
import { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { metodo, sesion } from "@/lib/auth";
import { claveCumple } from "@/lib/requisitosClave";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["POST"])) return;
  const token = await sesion(req);
  if (!token?.id) return res.status(401).json({ error: "No autenticado" });

  const { actual, nueva } = (req.body ?? {}) as { actual?: string; nueva?: string };
  const usuario = await prisma.user.findUnique({ where: { id: token.id } });
  if (!usuario || !usuario.activo) return res.status(403).json({ error: "Cuenta no habilitada" });

  if (!actual || !(await bcrypt.compare(actual, usuario.password))) {
    return res.status(400).json({ error: "La contraseña actual no es correcta.", campo: "actual" });
  }
  if (!nueva || !claveCumple(nueva)) {
    return res.status(400).json({ error: "La nueva contraseña no cumple los requisitos.", campo: "nueva" });
  }
  if (await bcrypt.compare(nueva, usuario.password)) {
    return res.status(400).json({ error: "La nueva contraseña debe ser distinta de la actual.", campo: "nueva" });
  }

  await prisma.user.update({
    where: { id: usuario.id },
    data: { password: await bcrypt.hash(nueva, 10), debeCambiarClave: false },
  });
  return res.status(200).json({ ok: true });
}
