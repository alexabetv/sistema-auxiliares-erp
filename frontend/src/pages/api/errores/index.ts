// GET /api/errores -> errores registrados por el ETL (datos reales de la BD)
import { NextApiRequest, NextApiResponse } from "next";
import { exigirRol, ROLES_PANEL } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Solo el panel (admin/viewer); un rendidor usa /api/portal/*
  if (!(await exigirRol(req, res, ROLES_PANEL))) return;
  if (req.method !== "GET") return res.status(405).json({ error: "Método no permitido" });

  const errores = await prisma.errorETL.findMany({ orderBy: { fecha: "desc" } });
  return res.status(200).json(errores);
}
