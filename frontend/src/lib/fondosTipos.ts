// Tipos del fondo por rendir que comparten el servidor y las pantallas.
// (src/lib/fondos.ts usa Prisma y no se puede importar desde el navegador.)

export interface SaldoFondo {
  asignado: number; // fondo regular que el area le entrego (neto de devoluciones y ajustes)
  emergencia: number; // fondo de emergencia entregado aparte (reserva del area)
  reembolsado: number; // lo que Tesoreria ya le devolvio por gastos de su bolsillo
  consumido: number; // documentos enviados al ERP (aprobados y con observaciones)
  comprometido: number; // rendiciones del portal en revision
  rechazado: number; // informativo: no descuenta
  disponible: number; // asignado + emergencia + reembolsado - consumido - comprometido
  porReembolsar: number; // aprobado que supera todo lo entregado: se le debe al trabajador
}

export type TipoMovimiento = "ASIGNACION" | "DEVOLUCION" | "AJUSTE" | "EMERGENCIA" | "REEMBOLSO";

export const ETIQUETA_MOVIMIENTO: Record<TipoMovimiento, string> = {
  ASIGNACION: "Asignación",
  DEVOLUCION: "Devolución",
  AJUSTE: "Ajuste",
  EMERGENCIA: "Fondo de emergencia",
  REEMBOLSO: "Reembolso",
};

/** Movimientos que forman el fondo regular (cuentan contra el presupuesto del area). */
export const TIPOS_REGULARES: TipoMovimiento[] = ["ASIGNACION", "DEVOLUCION", "AJUSTE"];

export const saldoVacio = (): SaldoFondo => ({
  asignado: 0, emergencia: 0, reembolsado: 0, consumido: 0, comprometido: 0, rechazado: 0, disponible: 0, porReembolsar: 0,
});

/** Todo lo que se le entrego al trabajador (regular + emergencia + reembolsos). */
export const entregado = (s: Pick<SaldoFondo, "asignado" | "emergencia" | "reembolsado">) => s.asignado + s.emergencia + s.reembolsado;

/** Porcentaje usado del fondo (0-100+), para medidores. */
export const usoFondo = (s: Pick<SaldoFondo, "asignado" | "emergencia" | "reembolsado" | "consumido" | "comprometido">) => {
  const base = entregado(s);
  return base > 0 ? ((s.consumido + s.comprometido) / base) * 100 : 0;
};

export type TipoCuentaBancaria = "CORRIENTE" | "VISTA" | "AHORRO" | "CUENTA_RUT";

export const ETIQUETA_CUENTA: Record<TipoCuentaBancaria, string> = {
  CORRIENTE: "Cuenta corriente",
  VISTA: "Cuenta vista",
  AHORRO: "Cuenta de ahorro",
  CUENTA_RUT: "CuentaRUT",
};

export const BANCOS = [
  "Banco de Chile", "Banco Estado", "Banco Santander", "Banco BCI", "Scotiabank", "Banco Itaú",
  "Banco Security", "Banco Falabella", "Banco Ripley", "Banco BICE", "Banco Consorcio", "Banco Internacional",
  "Coopeuch", "Tenpo", "Mercado Pago", "MACH",
];

/** "001234567890" -> "•••• 7890" */
export const enmascararCuenta = (n: string) => `•••• ${n.replace(/\s/g, "").slice(-4)}`;
