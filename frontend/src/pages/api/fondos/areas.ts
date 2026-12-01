// PUT /api/fondos/areas — cambia el presupuesto y/o la reserva de emergencia
// de un area. Solo admin. Ninguno puede quedar bajo lo que el area ya entrego.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";
import { asignadoDelArea, emergenciaDelArea } from "@/lib/fondos";
import { pesos } from "@/lib/formato";

const montoValido = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1_000_000_000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["PUT"])) return;
  if (!(await exigirRol(req, res, ["admin"]))) return;

  const nombre = String(req.body?.nombre ?? "");
  const area = await prisma.area.findUnique({ where: { nombre } });
  if (!area) return res.status(404).json({ error: "El área no existe." });

  const data: { presupuesto?: number; fondoEmergencia?: number } = {};
  if (req.body?.presupuesto !== undefined) {
    const presupuesto = Math.round(Number(req.body.presupuesto));
    if (!montoValido(presupuesto)) return res.status(400).json({ error: "Ingresa un presupuesto válido." });
    const asignado = await asignadoDelArea(nombre);
    if (presupuesto < asignado) {
      return res.status(400).json({ error: `El área ya repartió ${pesos(asignado)}: el presupuesto no puede ser menor.` });
    }
    data.presupuesto = presupuesto;
  }
  if (req.body?.fondoEmergencia !== undefined) {
    const fondoEmergencia = Math.round(Number(req.body.fondoEmergencia));
    if (!montoValido(fondoEmergencia)) return res.status(400).json({ error: "Ingresa una reserva de emergencia válida." });
    const entregada = await emergenciaDelArea(nombre);
    if (fondoEmergencia < entregada) {
      return res.status(400).json({ error: `El área ya entregó ${pesos(entregada)} de emergencia: la reserva no puede ser menor.` });
    }
    data.fondoEmergencia = fondoEmergencia;
  }
  if (Object.keys(data).length === 0) return res.status(400).json({ error: "No hay cambios que guardar." });

  const actualizada = await prisma.area.update({ where: { nombre }, data });
  return res.status(200).json(actualizada);
}
