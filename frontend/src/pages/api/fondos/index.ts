// GET /api/fondos — presupuesto de cada area, cuanto repartio entre sus
// trabajadores y el saldo de cada uno, mas los ultimos movimientos.
// Lo ven admin y viewer; solo admin registra cambios (movimientos.ts, areas.ts).
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo, ROLES_PANEL } from "@/lib/auth";
import { saldosPorRut } from "@/lib/fondos";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  if (!(await exigirRol(req, res, ROLES_PANEL))) return;

  const [areas, trabajadores, cuentas, saldos, movimientos] = await Promise.all([
    prisma.area.findMany({ orderBy: { nombre: "asc" } }),
    prisma.trabajador.findMany({ orderBy: { nombre: "asc" } }),
    prisma.user.findMany({ where: { rut: { not: null } }, select: { rut: true, activo: true } }),
    saldosPorRut(),
    prisma.movimientoFondo.findMany({
      orderBy: { creadoEn: "desc" },
      take: 40,
      include: { trabajador: { select: { nombre: true, area: true } } },
    }),
  ]);
  const conCuenta = new Map(cuentas.map((c) => [c.rut!, c.activo]));
  const cero = { asignado: 0, consumido: 0, comprometido: 0, rechazado: 0, disponible: 0 };

  const resultado = areas.map((a) => {
    const del = trabajadores.filter((t) => t.area === a.nombre).map((t) => ({
      rut: t.rut, nombre: t.nombre, cargo: t.cargo, centroCosto: t.centroCosto,
      cuenta: conCuenta.has(t.rut) ? (conCuenta.get(t.rut) ? "ACTIVA" : "DESACTIVADA") : "SIN_CUENTA",
      ...(saldos.get(t.rut) ?? cero),
    }));
    const suma = (k: keyof typeof cero) => del.reduce((s, t) => s + t[k], 0);
    return {
      nombre: a.nombre, centroCosto: a.centroCosto, presupuesto: a.presupuesto, actualizadoEn: a.actualizadoEn,
      asignado: suma("asignado"), consumido: suma("consumido"), comprometido: suma("comprometido"),
      rechazado: suma("rechazado"), disponible: suma("disponible"),
      sinAsignar: a.presupuesto - suma("asignado"),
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
  });
}
