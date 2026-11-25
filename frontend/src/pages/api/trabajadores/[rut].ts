// GET /api/trabajadores/:rut (solo admin) — busca en el maestro de trabajadores
// para completar el formulario de nueva cuenta (nombre, cargo, area, CeCo).
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";
import { normalizarRut, rutValido } from "@/lib/rut";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  if (!(await exigirRol(req, res, ["admin"]))) return;

  const rut = normalizarRut(String(req.query.rut ?? ""));
  if (!rutValido(rut)) return res.status(400).json({ error: "RUT inválido" });

  const t = await prisma.trabajador.findUnique({
    where: { rut },
    include: { usuario: { select: { id: true, activo: true } } },
  });
  if (!t) return res.status(404).json({ error: "No está en el maestro de trabajadores" });

  const documentos = await prisma.factura.count({ where: { rutRendidor: rut } });
  return res.status(200).json({
    rut: t.rut, nombre: t.nombre, correo: t.correo, cargo: t.cargo, area: t.area,
    centroCosto: t.centroCosto, tieneCuenta: !!t.usuario, documentos,
  });
}
