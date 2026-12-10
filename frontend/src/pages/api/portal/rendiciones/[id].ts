// DELETE /api/portal/rendiciones/:id — el rendidor anula una rendicion suya
// que nadie ha revisado todavia (ni el ETL ni Contabilidad). No se borra: queda
// ANULADA (trazabilidad). Su documento provisional del panel si se elimina.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";
import { DESCRIPCION_RECIBIDA, nroPortal } from "@/lib/rendicion";

const NO_SE_PUEDE = "No se puede anular: no existe o Contabilidad ya la revisó.";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["DELETE"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;

  const { id } = req.query as { id: string };
  const anulada = await prisma.$transaction(async (tx) => {
    // Filtrar por usuarioId: si no es suya, no la encuentra (y no revela si existe)
    const r = await tx.rendicionPortal.findFirst({
      where: { id, usuarioId: ctx.usuario.id, estado: "ENVIADA" },
      select: { numero: true },
    });
    if (!r) return false;
    const nro = nroPortal(r.numero);
    const doc = await tx.factura.findUnique({ where: { nroFactura: nro }, select: { descripcionEstado: true } });
    // Si el ETL ya la valido o Contabilidad ya la aprobo/rechazo, no se anula
    if (doc && doc.descripcionEstado !== DESCRIPCION_RECIBIDA) return false;
    const upd = await tx.rendicionPortal.updateMany({
      where: { id, usuarioId: ctx.usuario.id, estado: "ENVIADA" },
      data: { estado: "ANULADA" },
    });
    if (upd.count === 0) return false;
    if (doc) await tx.factura.delete({ where: { nroFactura: nro } });
    return true;
  });
  if (!anulada) return res.status(409).json({ error: NO_SE_PUEDE });
  return res.status(200).json({ ok: true });
}
