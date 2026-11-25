// DELETE /api/portal/rendiciones/:id — el rendidor anula una rendicion suya
// que el ETL todavia no proceso. No se borra: queda ANULADA (trazabilidad).
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["DELETE"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;

  const { id } = req.query as { id: string };
  // updateMany con usuarioId: si no es suya, no actualiza nada (y no revela si existe)
  const r = await prisma.rendicionPortal.updateMany({
    where: { id, usuarioId: ctx.usuario.id, estado: "ENVIADA" },
    data: { estado: "ANULADA" },
  });
  if (r.count === 0) {
    return res.status(409).json({ error: "No se puede anular: no existe o el ETL ya la procesó." });
  }
  return res.status(200).json({ ok: true });
}
