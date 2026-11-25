// src/lib/rut.ts — RUT chileno. Mismo calculo (modulo 11) que rut_valido()
// de etl/src/validador_flexfield.py.

/** "12.345.678-k" -> "12345678-K" (formato con el que se guarda y compara) */
export function normalizarRut(rut: string): string {
  return rut.replace(/[.\s]/g, "").toUpperCase();
}

export function digitoVerificador(cuerpo: string): string {
  let suma = 0;
  let factor = 2;
  for (const d of cuerpo.split("").reverse()) {
    suma += Number(d) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  return resto === 11 ? "0" : resto === 10 ? "K" : String(resto);
}

export function rutValido(rut: string): boolean {
  const limpio = normalizarRut(rut);
  const m = limpio.match(/^(\d{1,8})-([\dK])$/);
  return !!m && digitoVerificador(m[1]) === m[2];
}

/** "9998500-3" -> "9.998.500-3" */
export function formatearRut(rut: string): string {
  const limpio = normalizarRut(rut);
  const [cuerpo, dv] = limpio.split("-");
  if (!cuerpo || dv === undefined) return rut;
  return `${Number(cuerpo).toLocaleString("es-CL")}-${dv}`;
}

/** Mientras se escribe: deja solo digitos/K y pone el guion antes del ultimo caracter */
export function rutMientrasSeEscribe(valor: string): string {
  const s = valor.replace(/[^\dkK]/g, "").toUpperCase().slice(0, 9);
  if (s.length < 2) return s;
  return `${s.slice(0, -1)}-${s.slice(-1)}`;
}

/** "9.998.500-3" -> "9.998.***-3": para mostrar sin exponer el RUT completo */
export function enmascararRut(rut: string): string {
  const f = formatearRut(rut);
  return f.replace(/\.(\d{3})-/, ".***-");
}
