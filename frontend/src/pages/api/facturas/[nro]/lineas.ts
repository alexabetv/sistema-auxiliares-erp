// GET /api/facturas/F-0001/lineas -> lineas de detalle de esa factura
import { NextApiRequest, NextApiResponse } from "next";
import { exigirRol, ROLES_PANEL } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Solo el panel (admin/viewer); un rendidor usa /api/portal/*
  if (!(await exigirRol(req, res, ROLES_PANEL))) return;
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const { nro } = req.query as { nro: string };

  const factura = await prisma.factura.findUnique({
    where: { nroFactura: nro },
    include: { lineas: { orderBy: { nroLinea: "asc" } } },
  });

  if (!factura) return res.status(404).json({ error: "Factura no encontrada" });

  return res.status(200).json(factura.lineas);
}
