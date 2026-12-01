// GET /api/fondos/banco/:rut — datos bancarios completos de un trabajador,
// para que Tesoreria le transfiera un reembolso. Solo admin: el viewer no
// necesita la cuenta para su trabajo (minimo privilegio).
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  if (!(await exigirRol(req, res, ["admin"]))) return;

  const rut = String(req.query.rut ?? "").toUpperCase();
  const banco = await prisma.datosBancarios.findUnique({ where: { rut } });
  res.setHeader("Cache-Control", "no-store");
  if (!banco) return res.status(404).json({ error: "El trabajador aún no registra sus datos bancarios." });
  return res.status(200).json(banco);
}
