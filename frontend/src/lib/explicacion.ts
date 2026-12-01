// src/lib/explicacion.ts
// Traduce cada hallazgo del validador del ETL (ErrorETL.motivo) a lo que el
// trabajador necesita saber: CUAL es el error, POR QUE la politica lo exige y
// QUE debe hacer. Lo usa /api/portal/datos, en el servidor.
//
// Segregacion de funciones: el texto original puede traer la imputacion
// contable (por ejemplo "Combinacion contable 01.610140040.9401 no existe").
// Aqui nunca se copia el texto del validador: cada mensaje se reescribe y solo
// se conservan datos que el trabajador ya conoce (fechas, montos, cantidad de
// gastos, su RUT). Un mensaje que no se reconoce sale como texto generico.
import { interpretarMotivo, type Nivel } from "@/lib/reglas";

export interface Explicacion {
  nivel: Nivel;
  linea: number | null; // numero del gasto, si el error es de un gasto
  regla: string; // id de la regla (ancla de la politica)
  error: string; // que esta mal, en concreto
  porque: string; // que exige la politica
  queHacer: string;
}

// _fmt() del validador escribe "164.620" (enteros, punto de miles) o
// "1,234.56" (con decimales: siempre 2, coma de miles)
const pesos = (s: string) => {
  const t = String(s).replace(/[^\d,.-]/g, "");
  const n = Number(/\.\d{2}$/.test(t) ? t.replace(/,/g, "") : t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}` : s;
};

// Por que existe cada regla (resumen de la politica)
const POR_QUE: Record<string, string> = {
  rut: "La rendición debe identificar a quien rinde con un RUT válido, porque el reembolso y el descuento del fondo se hacen a esa persona.",
  fechas: "Cada documento debe tener una fecha real, que no sea posterior a hoy, para respaldar cuándo ocurrió el gasto.",
  cuadratura: "El total de la rendición debe ser exactamente la suma de sus gastos; si no cuadra, no se puede registrar.",
  combinacion: "Cada área solo puede rendir los tipos de gasto que tiene habilitados en el período.",
  "duplicados-cero": "Un gasto debe tener un monto real y cada rendición se registra una sola vez, para no pagar dos veces lo mismo.",
  descripcion: "Contabilidad necesita saber para qué fue cada gasto para aprobarlo.",
  otra: "La rendición no cumple una regla de la política de rendición de gastos.",
};

// Que debe hacer el trabajador segun la regla
const QUE_HACER: Record<string, string> = {
  rut: "Revisa que tu RUT esté bien registrado en la plataforma de rendiciones y vuelve a enviarla. Si está correcto, avisa a Contabilidad.",
  fechas: "Corrige la fecha del comprobante y vuelve a ingresar la rendición.",
  cuadratura: "Revisa los montos de cada gasto para que sumen el total, y vuelve a ingresarla.",
  combinacion: "Vuelve a ingresar ese gasto con otro tipo de gasto, o consulta a Contabilidad si crees que corresponde.",
  "duplicados-cero": "Elimina el gasto en cero o el duplicado, corrige el monto y vuelve a ingresarla.",
  descripcion: "Agrega una descripción que explique para qué fue el gasto.",
  otra: "Consulta a Contabilidad qué debes corregir.",
};

/** [patron del validador, texto para el trabajador (puede usar los grupos)] */
const TEXTOS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^RUT del proveedor vacio/i, () => "La rendición no tiene tu RUT."],
  [/^RUT del proveedor invalido \(([^)]*)\)/i, (m) => `El RUT informado (${m[1]}) no es válido: su dígito verificador no corresponde.`],
  [/^RUT de la linea \(([^)]*)\) distinto al de la cabecera \(([^)]*)\)/i, (m) => `Este gasto está a nombre de otro RUT (${m[1]}), distinto al de la rendición (${m[2]}).`],
  [/^Nombre del proveedor vacio/i, () => "La rendición no tiene tu nombre."],
  [/^Fecha de factura vacia/i, () => "La rendición no tiene fecha."],
  [/^Fecha de factura invalida \(([^)]*)\)/i, (m) => `La fecha de la rendición (${m[1]}) no existe en el calendario.`],
  [/^Fecha de factura futura \(([^)]*)\)/i, (m) => `La fecha de la rendición (${m[1]}) es posterior a hoy.`],
  [/^Fecha contable invalida \(([^)]*)\)/i, (m) => `La fecha de registro (${m[1]}) no es válida.`],
  [/^Importe de factura no numerico \(([^)]*)\)/i, (m) => `El total de la rendición (${m[1]}) no es un monto válido.`],
  [/^Importe de factura debe ser mayor a cero \(([^)]*)\)/i, (m) => `El total de la rendición es ${pesos(m[1])}: debe ser mayor que cero.`],
  [/^Importe de cabecera \(([^)]*)\) no cuadra con la suma de sus (\d+) lineas \(([^)]*)\)/i,
    (m) => `El total declarado (${pesos(m[1])}) no coincide con la suma de sus ${m[2]} gastos (${pesos(m[3])}).`],
  [/^Documento sin lineas/i, () => "La rendición no trae el detalle de sus gastos."],
  [/^Linea sin documento de cabecera/i, () => "Hay un gasto que no pertenece a ninguna rendición."],
  [/^Divisa no habitual \(([^)]*)\)/i, (m) => `La rendición está en ${m[1]}, no en pesos chilenos.`],
  [/^Combinacion contable .* esta vencida/i, () => "Este tipo de gasto ya no está habilitado para el área donde se registró."],
  [/^Combinacion contable .* no existe/i, () => "Este tipo de gasto no está habilitado para el área donde se registró."],
  [/^Combinacion .* no verificada/i, () => "No se pudo confirmar que este tipo de gasto esté habilitado para el área. Contabilidad lo revisará."],
  [/^Segmento \d/i, () => "Falta clasificar el gasto (tipo de gasto o área)."],
  [/^Numero de documento vacio/i, () => "La rendición no tiene número."],
  [/^Documento duplicado en el archivo \((\d+) veces\)/i, (m) => `La misma rendición llegó ${m[1]} veces.`],
  [/^Monto de linea en cero/i, () => "Este gasto tiene monto $0."],
  [/^Monto de linea no numerico \(([^)]*)\)/i, (m) => `El monto de este gasto (${m[1]}) no es un número válido.`],
  [/^Monto de linea negativo \(([^)]*)\)/i, (m) => `Este gasto tiene un monto negativo (${pesos(m[1])}).`],
  [/^Descripcion de linea vacia/i, () => "Este gasto no tiene descripción."],
  [/^Descripcion vacia/i, () => "La rendición no tiene descripción."],
];

export function explicarHallazgo(motivo: string): Explicacion {
  const h = interpretarMotivo(motivo);
  let error = "La rendición no cumple una regla de la política.";
  for (const [patron, texto] of TEXTOS) {
    const m = h.texto.match(patron);
    if (m) { error = texto(m); break; }
  }
  const regla = h.regla.id;
  return {
    nivel: h.nivel,
    linea: h.linea,
    regla,
    error,
    porque: POR_QUE[regla] ?? POR_QUE.otra,
    queHacer: QUE_HACER[regla] ?? QUE_HACER.otra,
  };
}
