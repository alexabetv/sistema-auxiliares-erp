// PUT /api/fondos/areas — cambia el presupuesto de un area. Solo admin.
// No puede quedar bajo lo que el area ya repartio entre sus trabajadores.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";
import { asignadoDelArea } from "@/lib/fondos";
import { pesos } from "@/lib/formato";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["PUT"])) return;
  if (!(await exigirRol(req, res, ["admin"]))) return;

  const nombre = String(req.body?.nombre ?? "");
  const presupuesto = Math.round(Number(req.body?.presupuesto));
  if (!Number.isFinite(presupuesto) || presupuesto < 0 || presupuesto > 1_000_000_000) {
    return res.status(400).json({ error: "Ingresa un presupuesto válido." });
  }
  const area = await prisma.area.findUnique({ where: { nombre } });
  if (!area) return res.status(404).json({ error: "El área no existe." });

  const asignado = await asignadoDelArea(nombre);
  if (presupuesto < asignado) {
    return res.status(400).json({ error: `El área ya repartió ${pesos(asignado)}: el presupuesto no puede ser menor.` });
  }
  const actualizada = await prisma.area.update({ where: { nombre }, data: { presupuesto } });
  return res.status(200).json(actualizada);
}
