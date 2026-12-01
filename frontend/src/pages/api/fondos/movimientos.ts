// POST /api/fondos/movimientos — Contabilidad entrega, recibe o ajusta fondos
// de un trabajador. Solo admin.
//   ASIGNACION (+): no puede superar lo que el area tiene sin repartir.
//   DEVOLUCION (-): no puede superar el saldo disponible del trabajador.
//   AJUSTE (+/-):   un ajuste negativo tampoco puede dejar el saldo bajo cero;
//                   uno positivo respeta el presupuesto del area.
//   EMERGENCIA (+): sale de la reserva de emergencia del area, no de su presupuesto.
//   REEMBOLSO (+):  devuelve al trabajador lo que puso de su bolsillo. No puede
//                   superar lo que se le debe y exige sus datos bancarios.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";
import { asignadoDelArea, emergenciaDelArea, saldoDe } from "@/lib/fondos";
import { pesos } from "@/lib/formato";

const TIPOS = ["ASIGNACION", "DEVOLUCION", "AJUSTE", "EMERGENCIA", "REEMBOLSO"] as const;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["POST"])) return;
  const token = await exigirRol(req, res, ["admin"]);
  if (!token) return;

  const b = req.body ?? {};
  const tipo = String(b.tipo ?? "") as (typeof TIPOS)[number];
  const valor = Math.round(Number(b.monto));
  const glosa = String(b.glosa ?? "").trim().slice(0, 120);
  const rut = String(b.rut ?? "").trim().toUpperCase();

  if (!TIPOS.includes(tipo)) return res.status(400).json({ error: "Tipo de movimiento no válido." });
  if (!Number.isFinite(valor) || valor === 0 || Math.abs(valor) > 50_000_000) {
    return res.status(400).json({ error: "Ingresa un monto distinto de cero (máximo $50.000.000)." });
  }
  if (tipo !== "AJUSTE" && valor < 0) return res.status(400).json({ error: "El monto debe ser positivo." });
  if (glosa.length < 3) return res.status(400).json({ error: "Agrega una glosa que explique el movimiento." });

  const trabajador = await prisma.trabajador.findUnique({ where: { rut } });
  if (!trabajador) return res.status(404).json({ error: "No existe un trabajador con ese RUT." });

  // Con signo: lo que entra (+) o sale (-) del fondo del trabajador
  const monto = tipo === "DEVOLUCION" ? -valor : valor;
  const area = await prisma.area.findUnique({ where: { nombre: trabajador.area } });

  if (tipo === "EMERGENCIA") {
    if (!area) return res.status(400).json({ error: `El área ${trabajador.area} no tiene presupuesto definido.` });
    const libre = area.fondoEmergencia - (await emergenciaDelArea(area.nombre));
    if (monto > libre) {
      return res.status(400).json({ error: `La reserva de emergencia de ${area.nombre} solo tiene ${pesos(libre)} disponibles.` });
    }
  } else if (tipo === "REEMBOLSO") {
    const saldo = await saldoDe(rut);
    if (monto > saldo.porReembolsar) {
      return res.status(400).json({ error: `A ${trabajador.nombre} se le deben ${pesos(saldo.porReembolsar)}: no se puede reembolsar más.` });
    }
    if (!(await prisma.datosBancarios.findUnique({ where: { rut } }))) {
      return res.status(400).json({ error: `${trabajador.nombre} aún no registra sus datos bancarios en el portal.` });
    }
  } else if (monto > 0) {
    if (!area) return res.status(400).json({ error: `El área ${trabajador.area} no tiene presupuesto definido.` });
    const libre = area.presupuesto - (await asignadoDelArea(area.nombre));
    if (monto > libre) {
      return res.status(400).json({ error: `El área ${area.nombre} solo tiene ${pesos(libre)} sin asignar. Aumenta su presupuesto primero.` });
    }
  } else {
    const saldo = await saldoDe(rut);
    if (-monto > saldo.disponible) {
      return res.status(400).json({ error: `El saldo disponible de ${trabajador.nombre} es ${pesos(saldo.disponible)}: no se puede descontar más.` });
    }
  }

  const creado = await prisma.movimientoFondo.create({
    data: { rut, tipo, monto, glosa, creadoPor: String(token.name ?? token.email ?? "Administrador") },
  });
  return res.status(201).json({ id: creado.id, saldo: await saldoDe(rut) });
}
