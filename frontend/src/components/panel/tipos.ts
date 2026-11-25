// Tipos de los datos que entregan las API del panel (/api/*).
export type EstadoFactura = "APROBADO" | "RECHAZADO" | "PENDIENTE";

export interface Factura {
  nroFactura: string;
  nombreProveedor: string;
  importeFactura: number;
  fechaFactura: string;
  estadoFlexfield: EstadoFactura;
  descripcionEstado: string;
}

export interface LineaFactura {
  nroLinea: number;
  descripcion: string;
  montoLinea: number;
}

export interface ErrorETL {
  id?: string;
  nroFactura: string;
  motivo: string;
  fecha: string;
}

export interface RespuestaERP {
  id?: string;
  nroFactura: string;
  estadoErp: string;
  fechaRespuesta: string;
}

export interface ControlETL {
  id: string;
  fechaEjecucion: string;
  estado: string; // EXITOSO | CON_ERRORES | FALLIDO
  registrosProcesados: number;
  duracionMs: number;
}

export interface DetalleFactura {
  cabecera: Factura | null;
  lineas: LineaFactura[];
  errores: ErrorETL[];
  respuestas: RespuestaERP[];
}

// Cada conjunto de datos se carga por separado, con su propio estado.
export type Carga<T> =
  | { estado: "cargando" }
  | { estado: "error"; mensaje: string }
  | { estado: "listo"; datos: T };

export const ETIQUETA_ESTADO: Record<EstadoFactura, string> = {
  APROBADO: "Aprobado",
  PENDIENTE: "Pendiente",
  RECHAZADO: "Rechazado",
};

// Colores del estado (mismos tonos que las insignias de la tabla)
export const COLOR_ESTADO: Record<EstadoFactura, string> = {
  APROBADO: "#16a34a",
  PENDIENTE: "#d97706",
  RECHAZADO: "#dc2626",
};
