// src/lib/requisitosClave.ts — requisitos de una contraseña nueva.
// Los usa la pagina /cambiar-clave (en vivo) y la API (validacion definitiva).
export interface Requisito { id: string; texto: string; ok: (clave: string) => boolean }

export const REQUISITOS_CLAVE: Requisito[] = [
  { id: "largo", texto: "Al menos 10 caracteres", ok: (c) => c.length >= 10 },
  { id: "mayus", texto: "Una mayúscula", ok: (c) => /[A-ZÁÉÍÓÚÑ]/.test(c) },
  { id: "minus", texto: "Una minúscula", ok: (c) => /[a-záéíóúñ]/.test(c) },
  { id: "digito", texto: "Un número", ok: (c) => /\d/.test(c) },
];

export const claveCumple = (c: string) => REQUISITOS_CLAVE.every((r) => r.ok(c));
