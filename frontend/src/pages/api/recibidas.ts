// GET /api/recibidas -> rendiciones enviadas desde el portal del trabajador que
// el ETL todavia no valida (aun no son documentos del panel). Asi Contabilidad
// ve que llegaron desde el momento en que el trabajador las envia.
import { NextApiRequest, NextApiResponse } from "next";
import { exigirRol, ROLES_PANEL } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { nroPortal } from "@/lib/rendicion";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!(await exigirRol(req, res, ROLES_PANEL))) return;
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const enviadas = await prisma.rendicionPortal.findMany({
    where: { estado: "ENVIADA" },
    orderBy: { creadaEn: "desc" },
    select: { numero: true, nombre: true, descripcion: true, total: true, creadaEn: true },
  });
  const publicadas = new Set(
    (await prisma.factura.findMany({
      where: { nroFactura: { in: enviadas.map((e) => nroPortal(e.numero)) } },
      select: { nroFactura: true },
    })).map((f) => f.nroFactura),
  );
  return res.status(200).json(
    enviadas
      .map((e) => ({ nro: nroPortal(e.numero), nombre: e.nombre, descripcion: e.descripcion, total: e.total, creadaEn: e.creadaEn }))
      .filter((e) => !publicadas.has(e.nro)),
  );
}
