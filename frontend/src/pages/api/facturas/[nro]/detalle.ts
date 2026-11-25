// GET /api/facturas/REND-1001/detalle -> todo lo de un documento en una sola respuesta:
// cabecera, lineas, hallazgos del ETL (errores y advertencias) y respuestas del ERP.
// Solo lectura; no reemplaza a /api/facturas/[nro]/lineas.
import { NextApiRequest, NextApiResponse } from "next";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return res.status(401).json({ error: "No autenticado" });
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const { nro } = req.query as { nro: string };

  const [factura, errores, respuestas] = await Promise.all([
    prisma.factura.findUnique({
      where: { nroFactura: nro },
      include: { lineas: { orderBy: { nroLinea: "asc" } } },
    }),
    prisma.errorETL.findMany({ where: { nroFactura: nro }, orderBy: { fecha: "desc" } }),
    prisma.respuestaERP.findMany({ where: { nroFactura: nro }, orderBy: { fechaRespuesta: "desc" } }),
  ]);

  if (!factura && errores.length === 0) {
    return res.status(404).json({ error: "Documento no encontrado" });
  }

  const { lineas = [], ...cabecera } = factura ?? {};
  return res.status(200).json({
    cabecera: factura ? cabecera : null,
    lineas,
    errores,
    respuestas,
  });
}
