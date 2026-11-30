// src/lib/fondos.ts — saldo del fondo por rendir (solo servidor).
//
// El saldo no se guarda en la base: se calcula cada vez a partir de
//   asignado     = suma de los movimientos del trabajador (asignaciones, devoluciones, ajustes)
//   consumido    = documentos que el ETL envio al ERP (APROBADO y PENDIENTE)
//   comprometido = rendiciones del portal que el ETL todavia no procesa (ENVIADA)
//   disponible   = asignado - consumido - comprometido
// Lo RECHAZADO no descuenta: no llego a Contabilidad.
import { prisma } from "@/lib/prisma";
import { nroPortal } from "@/lib/rendicion";
import type { SaldoFondo } from "@/lib/fondosTipos";

export type { SaldoFondo } from "@/lib/fondosTipos";

const vacio = (): SaldoFondo => ({ asignado: 0, consumido: 0, comprometido: 0, rechazado: 0, disponible: 0 });

/** Saldo de cada RUT (todos si no se indica la lista). */
export async function saldosPorRut(ruts?: string[]): Promise<Map<string, SaldoFondo>> {
  const filtroRut = ruts ? { in: ruts } : undefined;
  const [movs, docs, enviadas] = await Promise.all([
    prisma.movimientoFondo.groupBy({ by: ["rut"], where: { rut: filtroRut }, _sum: { monto: true } }),
    prisma.factura.groupBy({
      by: ["rutRendidor", "estadoFlexfield"],
      where: { rutRendidor: filtroRut ?? { not: null } },
      _sum: { importeFactura: true },
    }),
    prisma.rendicionPortal.findMany({ where: { rut: filtroRut, estado: "ENVIADA" }, select: { rut: true, numero: true, total: true } }),
  ]);

  // Una rendicion ENVIADA cuyo numero ya aparece como documento cuenta como
  // documento (el ETL la publico pero aun no la marca PROCESADA).
  const publicadas = new Set(
    (await prisma.factura.findMany({
      where: { nroFactura: { in: enviadas.map((e) => nroPortal(e.numero)) } },
      select: { nroFactura: true },
    })).map((f) => f.nroFactura),
  );

  const m = new Map<string, SaldoFondo>();
  const de = (rut: string) => m.get(rut) ?? (m.set(rut, vacio()), m.get(rut)!);
  for (const x of movs) de(x.rut).asignado += x._sum.monto ?? 0;
  for (const x of docs) {
    if (!x.rutRendidor) continue;
    const monto = x._sum.importeFactura ?? 0;
    if (x.estadoFlexfield === "RECHAZADO") de(x.rutRendidor).rechazado += monto;
    else de(x.rutRendidor).consumido += monto;
  }
  for (const e of enviadas) if (!publicadas.has(nroPortal(e.numero))) de(e.rut).comprometido += e.total;
  for (const s of m.values()) s.disponible = s.asignado - s.consumido - s.comprometido;
  return m;
}

export async function saldoDe(rut: string): Promise<SaldoFondo> {
  return (await saldosPorRut([rut])).get(rut) ?? vacio();
}

/** Asignado total de los trabajadores de un area (para no repartir mas que su presupuesto). */
export async function asignadoDelArea(area: string) {
  const ruts = (await prisma.trabajador.findMany({ where: { area }, select: { rut: true } })).map((t) => t.rut);
  const r = await prisma.movimientoFondo.aggregate({ where: { rut: { in: ruts } }, _sum: { monto: true } });
  return r._sum.monto ?? 0;
}
