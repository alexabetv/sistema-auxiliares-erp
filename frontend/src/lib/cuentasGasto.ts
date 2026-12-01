// src/lib/cuentasGasto.ts — imputacion contable de los gastos del portal (solo servidor).
//
// Segregacion de funciones: el trabajador elige solo el TIPO de gasto. La
// cuenta contable y el centro de costo los asigna el servidor (cuenta segun el
// tipo, CeCo segun el area del trabajador). Este modulo no se importa desde
// paginas ni componentes, para que el plan de cuentas no viaje al navegador.
import { prisma } from "@/lib/prisma";
import { COMPANIA, TIPOS_GASTO, type HabilitacionGastos } from "@/lib/rendicion";

// Cuentas de gasto del catalogo (politica, seccion 8)
const CUENTA_POR_TIPO: Record<string, string> = {
  movilizacion: "610110010",
  alimentacion: "610120020",
  traslados: "610130030",
  materiales: "610140040",
};
const CUENTA_IVA = "110221020";

export const cuentaDeTipo = (tipoId: string) => CUENTA_POR_TIPO[tipoId];

/**
 * Que tipos de gasto puede rendir un trabajador segun el catalogo contable
 * vigente para su centro de costo. Devuelve null si el catalogo aun no se
 * publico (el ETL igual valida todo en su corrida).
 */
export async function habilitacionPara(centroCosto: string): Promise<HabilitacionGastos | null> {
  const catalogo = await prisma.combinacionContable.findMany({
    where: { compania: COMPANIA, centroCosto },
    select: { cuenta: true, vigente: true },
  });
  if (catalogo.length === 0) return null;
  const vigente = (cuenta: string) => catalogo.some((c) => c.cuenta === cuenta && c.vigente);
  return {
    admiteIva: vigente(CUENTA_IVA),
    tipos: Object.fromEntries(TIPOS_GASTO.map((t) => [t.id, vigente(CUENTA_POR_TIPO[t.id])])),
  };
}
