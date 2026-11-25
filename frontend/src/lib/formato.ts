// Formatos de presentacion (es-CL)
export const pesos = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : `$${Math.round(n).toLocaleString("es-CL")}`;

export const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL");

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" });

export function duracion(ms: number) {
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toLocaleString("es-CL", { maximumFractionDigits: 1 })} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s % 60)} s`;
}
