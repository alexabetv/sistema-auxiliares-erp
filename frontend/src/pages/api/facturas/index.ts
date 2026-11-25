// GET /api/facturas -> lista todas las facturas (datos reales de la BD)
import { NextApiRequest, NextApiResponse } from "next";
import { exigirRol, ROLES_PANEL } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Solo el panel (admin/viewer); un rendidor usa /api/portal/*
  if (!(await exigirRol(req, res, ROLES_PANEL))) return;

  if (req.method === "GET") {
    const facturas = await prisma.factura.findMany({
      orderBy: { fechaFactura: "asc" },
    });
    return res.status(200).json(facturas);
  }

  return res.status(405).json({ error: "Método no permitido" });
}
