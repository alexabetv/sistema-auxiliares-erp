export type AdminRole = "admin" | "viewer";

export interface AdminUser {
  id: string;
  nombre: string;
  email: string;
  role: AdminRole;
  activo: boolean;
  fecha_creacion: string;
  ultimo_acceso: string;
}

export interface Factura {
  nro_factura: string;
  nombre_proveedor: string;
  importe_factura: number;
  estado_flexfield: "PENDIENTE" | "APROBADO" | "RECHAZADO";
  advertencia_flexfield: string | null;
  fecha_documento: string;
  rut_proveedor?: string;
}

export interface Auditoria {
  id: string;
  admin_id: string;
  nro_factura: string;
  accion: "APROBAR" | "RECHAZAR";
  motivo: string | null;
  fecha: string;
  ip_address: string;
}

export interface AprobacionRequest {
  facturas: string[];
  accion: "APROBAR" | "RECHAZAR";
  motivo?: string;
}

export interface AdminResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface AprobacionRequest {
  facturas: string[];
  accion: "APROBAR" | "RECHAZAR";
  motivo?: string;
}

export interface AdminResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
