// POST /api/facturas/actualizar-estado
// body: { nroFacturas: string[], nuevoEstado: "APROBADO" | "RECHAZADO" }
import { NextApiRequest, NextApiResponse } from "next";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return res.status(401).json({ error: "No autenticado" });
  // Solo el rol admin modifica estados; el rol viewer es de consulta
  // (politica de rendicion, seccion 11 "Uso de datos del panel").
  if (token.role !== "admin") {
    return res.status(403).json({ error: "Tu rol no permite cambiar estados" });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });

  const { nroFacturas, nuevoEstado } = req.body as {
    nroFacturas: string[];
    nuevoEstado: "APROBADO" | "RECHAZADO";
  };

  if (!Array.isArray(nroFacturas) || nroFacturas.length === 0) {
    return res.status(400).json({ error: "nroFacturas vacío" });
  }
  if (!["APROBADO", "RECHAZADO"].includes(nuevoEstado)) {
    return res.status(400).json({ error: "nuevoEstado inválido" });
  }

  const descripcion =
    nuevoEstado === "APROBADO" ? "Aprobado manualmente" : "Rechazado manualmente";

  const resultado = await prisma.factura.updateMany({
    where: { nroFactura: { in: nroFacturas } },
    data: { estadoFlexfield: nuevoEstado, descripcionEstado: descripcion },
  });

  return res.status(200).json({ actualizadas: resultado.count });
}
