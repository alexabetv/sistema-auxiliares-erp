// GET /api/fondos — presupuesto y reserva de emergencia de cada area, cuanto
// repartio entre sus trabajadores, el saldo de cada uno (y lo que se le debe
// reembolsar), mas los ultimos movimientos.
// Lo ven admin y viewer; solo admin registra cambios (movimientos.ts, areas.ts).
//
// "diagnostico" explica saldos que no cuadran: los fondos se descuentan con el
// RUT que el ETL escribe en cada documento. Si una base se pobló con una
// version del ETL anterior a esa columna (o el ETL no se ha vuelto a correr),
// lo rendido no descuenta de nadie.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo, ROLES_PANEL } from "@/lib/auth";
import { saldosPorRut } from "@/lib/fondos";
import { saldoVacio, type SaldoFondo } from "@/lib/fondosTipos";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  if (!(await exigirRol(req, res, ROLES_PANEL))) return;

  const [areas, trabajadores, cuentas, saldos, movimientos, conBanco, documentos, sinRut] = await Promise.all([
    prisma.area.findMany({ orderBy: { nombre: "asc" } }),
    prisma.trabajador.findMany({ orderBy: { nombre: "asc" } }),
    prisma.user.findMany({ where: { rut: { not: null } }, select: { rut: true, activo: true } }),
    saldosPorRut(),
    prisma.movimientoFondo.findMany({
      orderBy: { creadoEn: "desc" },
      take: 40,
      include: { trabajador: { select: { nombre: true, area: true } } },
    }),
    prisma.datosBancarios.findMany({ select: { rut: true } }),
    prisma.factura.count(),
    prisma.factura.count({ where: { rutRendidor: null } }),
  ]);
  const conCuenta = new Map(cuentas.map((c) => [c.rut!, c.activo]));
  const bancos = new Set(conBanco.map((b) => b.rut));

  const resultado = areas.map((a) => {
    const del = trabajadores.filter((t) => t.area === a.nombre).map((t) => ({
      rut: t.rut, nombre: t.nombre, cargo: t.cargo, centroCosto: t.centroCosto,
      cuenta: conCuenta.has(t.rut) ? (conCuenta.get(t.rut) ? "ACTIVA" : "DESACTIVADA") : "SIN_CUENTA",
      tieneBanco: bancos.has(t.rut),
      ...(saldos.get(t.rut) ?? saldoVacio()),
    }));
    const suma = (k: keyof SaldoFondo) => del.reduce((s, t) => s + t[k], 0);
    return {
      nombre: a.nombre, centroCosto: a.centroCosto, presupuesto: a.presupuesto, actualizadoEn: a.actualizadoEn,
      fondoEmergencia: a.fondoEmergencia,
      asignado: suma("asignado"), emergencia: suma("emergencia"), reembolsado: suma("reembolsado"),
      consumido: suma("consumido"), comprometido: suma("comprometido"),
      rechazado: suma("rechazado"), disponible: suma("disponible"), porReembolsar: suma("porReembolsar"),
      sinAsignar: a.presupuesto - suma("asignado"),
      emergenciaLibre: a.fondoEmergencia - suma("emergencia"),
      trabajadores: del,
    };
  });

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    areas: resultado,
    movimientos: movimientos.map((m) => ({
      id: m.id, rut: m.rut, nombre: m.trabajador.nombre, area: m.trabajador.area,
      tipo: m.tipo, monto: m.monto, glosa: m.glosa, creadoPor: m.creadoPor, creadoEn: m.creadoEn,
    })),
    diagnostico: { documentos, sinRut },
  });
}
