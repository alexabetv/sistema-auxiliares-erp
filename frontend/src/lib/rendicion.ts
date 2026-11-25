// src/lib/rendicion.ts
// Reglas de una rendicion ingresada en el portal. Las usan el asistente
// (validacion en vivo) y la API (validacion definitiva en el servidor).
// Son un adelanto de lo que valida el ETL (validador_flexfield.py), para que
// el trabajador corrija antes de enviar; el ETL igual vuelve a validar todo.

export const TASA_IVA = 0.19;
export const COMPANIA = "01";
export const PLAZO_RENDICION_DIAS = 30; // politica, seccion 2 (regla de la empresa)
export const MAX_LINEAS = 20;

export interface TipoGasto {
  id: string;
  nombre: string;
  cuenta: string;
  ejemplos: string;
  iva: boolean; // si normalmente trae IVA recuperable (boleta/factura afecta)
}

// Cuentas de gasto del catalogo (politica, seccion 8)
export const TIPOS_GASTO: TipoGasto[] = [
  { id: "movilizacion", nombre: "Movilización", cuenta: "610110010", ejemplos: "Pasajes, peajes, estacionamiento, combustible", iva: false },
  { id: "alimentacion", nombre: "Alimentación", cuenta: "610120020", ejemplos: "Almuerzos y colaciones en jornada de trabajo", iva: true },
  { id: "traslados", nombre: "Traslados", cuenta: "610130030", ejemplos: "Taxi o transporte de aplicación", iva: false },
  { id: "materiales", nombre: "Materiales y útiles", cuenta: "610140040", ejemplos: "Insumos, útiles y materiales de trabajo", iva: true },
];

export const tipoPorId = (id: string) => TIPOS_GASTO.find((t) => t.id === id);

export interface LineaEntrada {
  fecha: string; // aaaa-mm-dd
  tipoGasto: string;
  centroCosto: string;
  descripcion: string;
  nroComprobante: string;
  conIva: boolean;
  total: number; // monto total pagado (con IVA si corresponde), en pesos
}

export interface RendicionEntrada {
  fechaDocumento: string; // aaaa-mm-dd
  descripcion: string;
  anticipo?: string;
  lineas: LineaEntrada[];
}

export interface Combinacion { cuenta: string; centroCosto: string; vigente: boolean }

export interface Problema {
  campo: string; // "descripcion", "lineas.0.total", ...
  mensaje: string;
  nivel: "error" | "aviso";
  seccion?: string; // ancla de la politica
}

/** IVA incluido en un monto total: total = neto * 1,19 */
export function desglosarIva(total: number, conIva: boolean) {
  if (!conIva) return { neto: total, iva: 0 };
  const neto = Math.round(total / (1 + TASA_IVA));
  return { neto, iva: total - neto };
}

const hoyIso = () => new Date().toLocaleDateString("en-CA"); // aaaa-mm-dd local
const fechaValida = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00`).getTime())
  && new Date(`${s}T12:00:00`).toISOString().slice(0, 10) === s;
const diasDesde = (s: string) => Math.floor((Date.now() - new Date(`${s}T12:00:00`).getTime()) / 86_400_000);

export function validarRendicion(r: RendicionEntrada, catalogo: Combinacion[] | null): Problema[] {
  const p: Problema[] = [];
  const hoy = hoyIso();

  if (!fechaValida(r.fechaDocumento)) p.push({ campo: "fechaDocumento", mensaje: "Ingresa una fecha válida.", nivel: "error", seccion: "fechas" });
  else if (r.fechaDocumento > hoy) p.push({ campo: "fechaDocumento", mensaje: "La fecha no puede ser futura.", nivel: "error", seccion: "fechas" });

  const desc = r.descripcion.trim();
  if (desc.length < 10) p.push({ campo: "descripcion", mensaje: "Describe el motivo de la rendición (mínimo 10 caracteres).", nivel: "error", seccion: "respaldos" });
  if (desc.length > 200) p.push({ campo: "descripcion", mensaje: "Máximo 200 caracteres.", nivel: "error" });

  if (r.anticipo && !/^SOL-\d{3,6}$/i.test(r.anticipo.trim())) {
    p.push({ campo: "anticipo", mensaje: "El anticipo debe tener el formato SOL-0000.", nivel: "error", seccion: "objetivo-alcance" });
  }

  if (r.lineas.length === 0) p.push({ campo: "lineas", mensaje: "Agrega al menos un gasto.", nivel: "error", seccion: "cuadratura" });
  if (r.lineas.length > MAX_LINEAS) p.push({ campo: "lineas", mensaje: `Máximo ${MAX_LINEAS} gastos por rendición.`, nivel: "error" });

  const comprobantes = new Map<string, number>();
  r.lineas.forEach((l, i) => {
    const c = `lineas.${i}`;
    const tipo = tipoPorId(l.tipoGasto);
    if (!fechaValida(l.fecha)) p.push({ campo: `${c}.fecha`, mensaje: "Fecha inválida.", nivel: "error", seccion: "fechas" });
    else if (l.fecha > hoy) p.push({ campo: `${c}.fecha`, mensaje: "La fecha del gasto no puede ser futura.", nivel: "error", seccion: "fechas" });
    else if (diasDesde(l.fecha) > PLAZO_RENDICION_DIAS) {
      p.push({ campo: `${c}.fecha`, mensaje: `Gasto con más de ${PLAZO_RENDICION_DIAS} días: fuera del plazo de rendición.`, nivel: "aviso", seccion: "plazos" });
    }
    if (!tipo) p.push({ campo: `${c}.tipoGasto`, mensaje: "Elige el tipo de gasto.", nivel: "error", seccion: "combinaciones" });
    if (!Number.isInteger(l.total) || l.total <= 0) p.push({ campo: `${c}.total`, mensaje: "El monto debe ser mayor que cero (pesos, sin decimales).", nivel: "error", seccion: "duplicados-cero" });
    else if (l.total > 5_000_000) p.push({ campo: `${c}.total`, mensaje: "Monto sobre $5.000.000: revisa que esté bien digitado.", nivel: "aviso" });
    if (l.descripcion.trim().length < 3) p.push({ campo: `${c}.descripcion`, mensaje: "Describe el gasto.", nivel: "error", seccion: "respaldos" });
    const comp = l.nroComprobante.trim().toUpperCase();
    if (!comp) p.push({ campo: `${c}.nroComprobante`, mensaje: "Ingresa el N.º de boleta o factura (o «S/N» si no tiene).", nivel: "error", seccion: "respaldos" });
    else if (comp !== "S/N") {
      if (comprobantes.has(comp)) p.push({ campo: `${c}.nroComprobante`, mensaje: `Comprobante repetido (también en el gasto ${comprobantes.get(comp)! + 1}).`, nivel: "error", seccion: "duplicados-cero" });
      comprobantes.set(comp, i);
    }
    if (tipo && catalogo && catalogo.length > 0) {
      const combo = catalogo.find((x) => x.cuenta === tipo.cuenta && x.centroCosto === l.centroCosto);
      if (!combo) p.push({ campo: `${c}.centroCosto`, mensaje: `«${tipo.nombre}» no está habilitado para el centro de costo ${l.centroCosto}.`, nivel: "error", seccion: "combinaciones" });
      else if (!combo.vigente) p.push({ campo: `${c}.centroCosto`, mensaje: `La combinación ${tipo.cuenta} / ${l.centroCosto} está vencida.`, nivel: "error", seccion: "combinaciones" });
      if (l.conIva) {
        const iva = catalogo.find((x) => x.cuenta === "110221020" && x.centroCosto === l.centroCosto);
        if (!iva?.vigente) p.push({ campo: `${c}.conIva`, mensaje: `El centro de costo ${l.centroCosto} no admite IVA crédito fiscal.`, nivel: "error", seccion: "impuestos" });
      }
    }
  });
  return p;
}

export const totalRendicion = (lineas: LineaEntrada[]) => lineas.reduce((s, l) => s + (Number(l.total) || 0), 0);
export const nroPortal = (numero: number) => `WEB-${String(numero).padStart(5, "0")}`;
