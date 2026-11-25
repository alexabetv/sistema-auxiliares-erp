// src/lib/reglas.ts
// Relaciona cada mensaje del validador del ETL (etl/src/validador_flexfield.py)
// con un tipo de regla y con la seccion de la politica que la explica
// (content/politicas/politica-rendicion-gastos.md, anclas {#id}).
// Si el validador agrega o cambia un mensaje, hay que actualizar esta tabla.

export type Nivel = "ERROR" | "ADVERTENCIA";

export interface Regla {
  id: string;
  nombre: string;
  seccion: string; // ancla de la politica
  patrones: RegExp[];
}

export const URL_POLITICA = "/admin/politicas";

export const REGLAS: Regla[] = [
  {
    id: "rut",
    nombre: "RUT del rendidor",
    seccion: "datos-rendidor",
    patrones: [/^RUT del proveedor/i, /^RUT de la linea/i, /^Nombre del proveedor vacio/i],
  },
  {
    id: "fechas",
    nombre: "Fechas",
    seccion: "fechas",
    patrones: [/^Fecha de factura/i, /^Fecha contable/i],
  },
  {
    id: "cuadratura",
    nombre: "Cuadratura e importe",
    seccion: "cuadratura",
    patrones: [
      /^Importe de cabecera .* no cuadra/i,
      /^Importe de factura/i,
      /^Documento sin lineas/i,
      /^Linea sin documento de cabecera/i,
      /^Divisa no habitual/i,
    ],
  },
  {
    id: "combinacion",
    nombre: "Combinación contable",
    seccion: "combinaciones",
    patrones: [/^Combinacion contable/i, /^Combinacion .* no verificada/i, /^Segmento \d/i],
  },
  {
    id: "duplicados-cero",
    nombre: "Duplicados y montos",
    seccion: "duplicados-cero",
    patrones: [/^Numero de documento vacio/i, /^Documento duplicado/i, /^Monto de linea/i],
  },
  {
    id: "descripcion",
    nombre: "Descripción del gasto",
    seccion: "respaldos",
    patrones: [/^Descripcion/i],
  },
];

export const REGLA_OTRA: Regla = {
  id: "otra",
  nombre: "Otra",
  seccion: "estados",
  patrones: [],
};

export interface Hallazgo {
  nivel: Nivel;
  linea: number | null;
  texto: string;
  regla: Regla;
}

// "[ERROR] Linea 2: Monto de linea en cero" -> { nivel, linea: 2, texto, regla }
export function interpretarMotivo(motivo: string): Hallazgo {
  let resto = motivo.trim();
  let nivel: Nivel = "ERROR";
  const m = resto.match(/^\[(ERROR|ADVERTENCIA)\]\s*/i);
  if (m) {
    nivel = m[1].toUpperCase() as Nivel;
    resto = resto.slice(m[0].length);
  }
  let linea: number | null = null;
  const l = resto.match(/^Linea (\d+):\s*/i);
  if (l) {
    linea = Number(l[1]);
    resto = resto.slice(l[0].length);
  }
  const regla = REGLAS.find((r) => r.patrones.some((p) => p.test(resto))) ?? REGLA_OTRA;
  return { nivel, linea, texto: resto, regla };
}

export function reglaPorId(id: string): Regla {
  return REGLAS.find((r) => r.id === id) ?? REGLA_OTRA;
}

export const URL_POLITICA_PORTAL = "/portal/politica";

/** Enlace a una seccion de la politica (base: panel o portal del rendidor) */
export function enlacePolitica(seccion: string, base: string = URL_POLITICA) {
  return `${base}#${seccion}`;
}
