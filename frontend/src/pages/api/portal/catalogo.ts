// GET /api/portal/catalogo — combinaciones contables (publicadas por el ETL)
// para el formulario de nueva rendicion: que centros de costo admite cada cuenta.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";
import { COMPANIA } from "@/lib/rendicion";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  if (!(await exigirRendidor(req, res))) return;
  const combinaciones = await prisma.combinacionContable.findMany({
    where: { compania: COMPANIA },
    select: { cuenta: true, centroCosto: true, vigente: true },
    orderBy: [{ cuenta: "asc" }, { centroCosto: "asc" }],
  });
  return res.status(200).json({ combinaciones });
}
