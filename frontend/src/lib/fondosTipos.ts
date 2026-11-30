// Tipos del fondo por rendir que comparten el servidor y las pantallas.
// (src/lib/fondos.ts usa Prisma y no se puede importar desde el navegador.)

export interface SaldoFondo {
  asignado: number; // lo que el area le entrego (neto de devoluciones y ajustes)
  consumido: number; // documentos enviados al ERP (aprobados y con observaciones)
  comprometido: number; // rendiciones del portal en revision
  rechazado: number; // informativo: no descuenta
  disponible: number; // asignado - consumido - comprometido
}

export type TipoMovimiento = "ASIGNACION" | "DEVOLUCION" | "AJUSTE";

export const ETIQUETA_MOVIMIENTO: Record<TipoMovimiento, string> = {
  ASIGNACION: "Asignación",
  DEVOLUCION: "Devolución",
  AJUSTE: "Ajuste",
};

/** Porcentaje usado del fondo (0-100+), para medidores. */
export const usoFondo = (s: Pick<SaldoFondo, "asignado" | "consumido" | "comprometido">) =>
  s.asignado > 0 ? ((s.consumido + s.comprometido) / s.asignado) * 100 : 0;
