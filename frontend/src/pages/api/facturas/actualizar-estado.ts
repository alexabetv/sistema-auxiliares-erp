// POST /api/facturas/actualizar-estado
// body: { nroFacturas: string[], nuevoEstado: "APROBADO" | "RECHAZADO" }
import { NextApiRequest, NextApiResponse } from "next";
import { exigirRol } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Solo el rol admin modifica estados; viewer es de consulta y rendidor solo
  // ve lo suyo (politica de rendicion, seccion 11 "Uso de datos del panel").
  if (!(await exigirRol(req, res, ["admin"]))) return;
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
