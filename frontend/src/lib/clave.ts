// src/lib/clave.ts — contraseñas temporales (solo servidor: usa crypto de Node).
// Los requisitos de una contraseña nueva estan en requisitosClave.ts (cliente y servidor).
import { randomInt } from "crypto";

// Sin caracteres que se confunden al dictarlos (0/O, 1/l/I)
const LETRAS = "abcdefghjkmnpqrstuvwxyz";
const MAYUS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITOS = "23456789";

/** Contraseña temporal legible, p. ej. "Kmrt-7hqz-P4" (12 caracteres). */
export function claveTemporal(): string {
  const de = (s: string, n: number) => Array.from({ length: n }, () => s[randomInt(s.length)]).join("");
  return `${de(MAYUS, 1)}${de(LETRAS, 3)}-${de(DIGITOS, 1)}${de(LETRAS, 3)}-${de(MAYUS, 1)}${de(DIGITOS, 1)}`;
}
