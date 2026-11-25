// Formatos de presentacion (es-CL)
export const pesos = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : `$${Math.round(n).toLocaleString("es-CL")}`;

// Fechas de documento (sin hora): el ETL las guarda a medianoche y llegan como
// "2026-10-18T00:00:00.000Z". Se formatean en UTC; con la zona local de Chile
// (UTC-3) se mostraba el dia anterior (17-10-2026).
export const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: "UTC" });

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" });

export function duracion(ms: number) {
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toLocaleString("es-CL", { maximumFractionDigits: 1 })} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s % 60)} s`;
}
