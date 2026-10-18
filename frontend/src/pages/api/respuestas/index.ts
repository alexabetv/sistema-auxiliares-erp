// GET /api/respuestas -> respuestas del ERP destino (datos reales de la BD)
import { NextApiRequest, NextApiResponse } from "next";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) return res.status(401).json({ error: "No autenticado" });
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const respuestas = await prisma.respuestaERP.findMany({ orderBy: { fechaRespuesta: "desc" } });
  return res.status(200).json(respuestas);
}
