// Modelo del portal del rendidor: une los documentos que publico el ETL con
// las rendiciones que el trabajador envio desde el portal y aun no procesa.
import type { EstadoFactura } from "@/components/panel/tipos";
import { Hallazgo, interpretarMotivo } from "@/lib/reglas";
import { nroPortal } from "@/lib/rendicion";
import type { SaldoFondo, TipoMovimiento } from "@/lib/fondosTipos";

export interface Trabajador { nombre: string; rut: string; correo: string; cargo: string; area: string; centroCosto: string }
export interface DocumentoApi {
  nroFactura: string; nombreProveedor: string; importeFactura: number; fechaFactura: string;
  estadoFlexfield: EstadoFactura; descripcionEstado: string; createdAt: string; updatedAt: string;
  lineas: { nroLinea: number; descripcion: string; montoLinea: number }[];
}
export interface LineaSolicitud {
  nroLinea: number; fecha: string; tipoGasto: string; cuenta: string; centroCosto: string;
  descripcion: string; nroComprobante: string; conIva: boolean; neto: number; iva: number; total: number;
}
export interface SolicitudApi {
  id: string; numero: number; fechaDocumento: string; descripcion: string; anticipo: string | null;
  total: number; estado: "ENVIADA" | "PROCESADA" | "ANULADA"; creadaEn: string; procesadaEn: string | null;
  lineas: LineaSolicitud[];
}
export interface FondoPortal extends SaldoFondo {
  area: string;
  presupuestoArea: number | null;
  movimientos: { tipo: TipoMovimiento; monto: number; glosa: string; fecha: string }[];
}
export interface DatosPortal {
  trabajador: Trabajador;
  documentos: DocumentoApi[];
  errores: { nroFactura: string; motivo: string; fecha: string }[];
  respuestas: { nroFactura: string; estadoErp: string; fechaRespuesta: string }[];
  solicitudes: SolicitudApi[];
  fondo: FondoPortal;
}

// Estado tal como lo ve el trabajador
export type EstadoPortal = "EN_REVISION" | EstadoFactura | "ANULADA";

export interface Rendicion {
  clave: string;
  nro: string;
  fecha: string; // del documento
  monto: number;
  estado: EstadoPortal;
  descripcion: string; // motivo (portal) o resultado de la validacion (ETL)
  origen: "PORTAL" | "SISTEMA"; // ingresada aqui o recibida desde la plataforma de rendiciones
  documento?: DocumentoApi;
  solicitud?: SolicitudApi;
  hallazgos: Hallazgo[];
  erp?: string;
}

export const ETIQUETA: Record<EstadoPortal, string> = {
  EN_REVISION: "En revisión",
  APROBADO: "Aprobada",
  PENDIENTE: "Con observaciones",
  RECHAZADO: "Rechazada",
  ANULADA: "Anulada",
};

export const COLOR: Record<EstadoPortal, string> = {
  EN_REVISION: "#2563eb",
  APROBADO: "#16a34a",
  PENDIENTE: "#d97706",
  RECHAZADO: "#dc2626",
  ANULADA: "#94a3b8",
};

// Que debe hacer el trabajador segun la regla incumplida
export const QUE_HACER: Record<string, string> = {
  rut: "Revisa que tu RUT esté bien registrado en la plataforma de rendiciones. Si está correcto, avisa a Contabilidad.",
  fechas: "Corrige la fecha del comprobante: debe existir en el calendario y no puede ser posterior a hoy.",
  cuadratura: "El total no coincide con la suma de los gastos, o falta el detalle. Revisa los montos de cada gasto.",
  combinacion: "El gasto quedó en una cuenta o centro de costo no habilitado. Vuelve a ingresarlo con otro tipo de gasto o centro de costo.",
  "duplicados-cero": "Hay un gasto en cero, un monto negativo o un documento repetido. Elimínalo o corrige el monto.",
  descripcion: "Agrega una descripción que explique para qué fue el gasto.",
  otra: "Revisa esta observación con Contabilidad.",
};

/** 1 -> "1 rendición", 3 -> "3 rendiciones" (el plural no lleva tilde) */
export const rendiciones = (n: number) => `${n} ${n === 1 ? "rendición" : "rendiciones"}`;

// Texto para el trabajador segun el estado (el del ETL es tecnico)
const RESUMEN: Partial<Record<EstadoPortal, string>> = {
  APROBADO: "Aprobada y enviada a Contabilidad",
  PENDIENTE: "Enviada a Contabilidad con observaciones",
  RECHAZADO: "Retenida: tiene datos por corregir",
};

export function construirRendiciones(d: DatosPortal): Rendicion[] {
  const hallazgos = new Map<string, Hallazgo[]>();
  for (const e of d.errores) hallazgos.set(e.nroFactura, [...(hallazgos.get(e.nroFactura) ?? []), interpretarMotivo(e.motivo)]);
  const erp = new Map<string, string>();
  for (const r of d.respuestas) if (!erp.has(r.nroFactura)) erp.set(r.nroFactura, r.estadoErp);
  const solPorNro = new Map(d.solicitudes.map((s) => [nroPortal(s.numero), s]));

  const lista: Rendicion[] = d.documentos.map((doc) => ({
    clave: doc.nroFactura,
    nro: doc.nroFactura,
    fecha: doc.fechaFactura,
    monto: doc.importeFactura,
    estado: doc.estadoFlexfield,
    descripcion: solPorNro.get(doc.nroFactura)?.descripcion ?? RESUMEN[doc.estadoFlexfield] ?? doc.descripcionEstado,
    origen: solPorNro.has(doc.nroFactura) ? "PORTAL" : "SISTEMA",
    documento: doc,
    solicitud: solPorNro.get(doc.nroFactura),
    hallazgos: hallazgos.get(doc.nroFactura) ?? [],
    erp: erp.get(doc.nroFactura),
  }));
  const publicados = new Set(d.documentos.map((x) => x.nroFactura));
  // Enviadas (o anuladas) desde el portal que el ETL aun no publico
  for (const s of d.solicitudes) {
    const nro = nroPortal(s.numero);
    if (publicados.has(nro)) continue;
    lista.push({
      clave: nro, nro, fecha: s.fechaDocumento, monto: s.total,
      estado: s.estado === "ANULADA" ? "ANULADA" : "EN_REVISION",
      descripcion: s.descripcion, origen: "PORTAL", solicitud: s, hallazgos: [],
    });
  }
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.nro.localeCompare(a.nro));
}
