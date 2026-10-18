// GET /api/facturas/F-0001/lineas -> lineas de detalle de esa factura
import { NextApiRequest, NextApiResponse } from "next";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return res.status(401).json({ error: "No autenticado" });
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const { nro } = req.query as { nro: string };

  const factura = await prisma.factura.findUnique({
    where: { nroFactura: nro },
    include: { lineas: { orderBy: { nroLinea: "asc" } } },
  });

  if (!factura) return res.status(404).json({ error: "Factura no encontrada" });

  return res.status(200).json(factura.lineas);
}
