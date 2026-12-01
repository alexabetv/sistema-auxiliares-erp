// Modelo del portal del rendidor: une los documentos que publico el ETL con
// las rendiciones que el trabajador envio desde el portal y aun no procesa.
// La API (/api/portal/datos) entrega el estado de cada rendicion y, si se
// rechazo u observo, el motivo ya explicado para el trabajador (sin el texto
// tecnico del validador). No envia respuestas del ERP, datos contables ni
// informacion de otros trabajadores o areas.
import type { EstadoFactura } from "@/components/panel/tipos";
import { nroPortal } from "@/lib/rendicion";
import type { Explicacion } from "@/lib/explicacion";
import type { SaldoFondo, TipoCuentaBancaria, TipoMovimiento } from "@/lib/fondosTipos";

export type Motivo = Explicacion;

export interface Trabajador { nombre: string; rut: string; correo: string; cargo: string; area: string }
export interface DocumentoApi {
  nroFactura: string; importeFactura: number; fechaFactura: string;
  estadoFlexfield: EstadoFactura;
  lineas: { nroLinea: number; descripcion: string; montoLinea: number }[];
}
export interface LineaSolicitud {
  nroLinea: number; fecha: string; tipoGasto: string;
  descripcion: string; nroComprobante: string; conIva: boolean; neto: number; iva: number; total: number;
}
export interface SolicitudApi {
  id: string; numero: number; fechaDocumento: string; descripcion: string; anticipo: string | null;
  total: number; estado: "ENVIADA" | "PROCESADA" | "ANULADA"; creadaEn: string; procesadaEn: string | null;
  lineas: LineaSolicitud[];
}
export interface FondoPortal extends SaldoFondo {
  area: string;
  movimientos: { tipo: TipoMovimiento; monto: number; glosa: string; fecha: string }[];
}
/** Totales del area del trabajador (sin el detalle de otras personas) */
export interface AreaPortal {
  nombre: string; trabajadores: number; presupuesto: number; asignado: number;
  fondoEmergencia: number; emergenciaEntregada: number;
}
export interface BancoPortal {
  banco: string; tipoCuenta: TipoCuentaBancaria; numeroCuenta: string; // enmascarado
  titular: string; correoAviso: string; actualizadoEn: string;
}
export interface DatosPortal {
  trabajador: Trabajador;
  documentos: DocumentoApi[];
  motivos: (Motivo & { nroFactura: string })[];
  solicitudes: SolicitudApi[];
  fondo: FondoPortal;
  area: AreaPortal | null;
  banco: BancoPortal | null;
}

// Estado tal como lo ve el trabajador
export type EstadoPortal = "EN_REVISION" | EstadoFactura | "ANULADA";

export interface Rendicion {
  clave: string;
  nro: string;
  fecha: string; // del documento
  monto: number;
  estado: EstadoPortal;
  descripcion: string; // motivo (portal) o resumen del estado
  origen: "PORTAL" | "SISTEMA"; // ingresada aqui o recibida desde la plataforma de rendiciones
  documento?: DocumentoApi;
  solicitud?: SolicitudApi;
  motivos: Motivo[]; // por que se rechazo u observo (vacio si se aprobo)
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

// Que significa cada estado para el trabajador y que debe hacer
export const QUE_SIGNIFICA: Record<EstadoPortal, string> = {
  EN_REVISION: "Contabilidad la revisará en la próxima corrida del proceso automático. Mientras tanto puedes anularla si te equivocaste.",
  APROBADO: "Fue aprobada y descontada de tu fondo. No tienes que hacer nada.",
  PENDIENTE: "Fue aceptada y descuenta de tu fondo, pero tiene observaciones que conviene corregir en tus próximas rendiciones.",
  RECHAZADO: "No fue aceptada y no descuenta de tu fondo. Corrige lo que se indica abajo y vuelve a ingresarla.",
  ANULADA: "La anulaste antes de que se revisara. No se envió a Contabilidad.",
};

/** 1 -> "1 rendición", 3 -> "3 rendiciones" (el plural no lleva tilde) */
export const rendiciones = (n: number) => `${n} ${n === 1 ? "rendición" : "rendiciones"}`;

const RESUMEN: Partial<Record<EstadoPortal, string>> = {
  APROBADO: "Rendición aprobada",
  PENDIENTE: "Rendición con observaciones",
  RECHAZADO: "Rendición rechazada",
};

export function construirRendiciones(d: DatosPortal): Rendicion[] {
  const solPorNro = new Map(d.solicitudes.map((s) => [nroPortal(s.numero), s]));
  const motivos = new Map<string, Motivo[]>();
  for (const { nroFactura, ...m } of d.motivos) motivos.set(nroFactura, [...(motivos.get(nroFactura) ?? []), m]);
  // Primero los errores (lo que rechaza), luego las observaciones
  for (const lista of motivos.values()) lista.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "ERROR" ? -1 : 1));

  const lista: Rendicion[] = d.documentos.map((doc) => ({
    clave: doc.nroFactura,
    nro: doc.nroFactura,
    fecha: doc.fechaFactura,
    monto: doc.importeFactura,
    estado: doc.estadoFlexfield,
    descripcion: solPorNro.get(doc.nroFactura)?.descripcion ?? RESUMEN[doc.estadoFlexfield] ?? "",
    origen: solPorNro.has(doc.nroFactura) ? "PORTAL" : "SISTEMA",
    documento: doc,
    solicitud: solPorNro.get(doc.nroFactura),
    motivos: motivos.get(doc.nroFactura) ?? [],
  }));
  const publicados = new Set(d.documentos.map((x) => x.nroFactura));
  // Enviadas (o anuladas) desde el portal que el ETL aun no publico
  for (const s of d.solicitudes) {
    const nro = nroPortal(s.numero);
    if (publicados.has(nro)) continue;
    lista.push({
      clave: nro, nro, fecha: s.fechaDocumento, monto: s.total,
      estado: s.estado === "ANULADA" ? "ANULADA" : "EN_REVISION",
      descripcion: s.descripcion, origen: "PORTAL", solicitud: s, motivos: [],
    });
  }
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.nro.localeCompare(a.nro));
}
