import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { Insignia } from "./Estados";
import { ETIQUETA_ESTADO, EstadoFactura } from "./tipos";

export function InsigniaEstado({ estado }: { estado: EstadoFactura }) {
  if (estado === "APROBADO") return <Insignia color="verde"><CheckCircle2 className="h-3 w-3" />{ETIQUETA_ESTADO[estado]}</Insignia>;
  if (estado === "RECHAZADO") return <Insignia color="rojo"><XCircle className="h-3 w-3" />{ETIQUETA_ESTADO[estado]}</Insignia>;
  return <Insignia color="ambar"><Clock className="h-3 w-3" />{ETIQUETA_ESTADO[estado]}</Insignia>;
}

export const ETIQUETA_ERP: Record<string, string> = {
  CONTABILIZADO: "Contabilizado",
  RECHAZADO_ERP: "Rechazado por el ERP",
  EN_PROCESO: "En proceso",
};

export function InsigniaErp({ estado }: { estado: string | undefined }) {
  if (!estado) return <span className="text-xs text-slate-400">—</span>;
  const color = estado === "CONTABILIZADO" ? "verde" : estado === "RECHAZADO_ERP" ? "rojo" : "azul";
  return <Insignia color={color}>{ETIQUETA_ERP[estado] ?? estado}</Insignia>;
}

export function InsigniaNivel({ nivel }: { nivel: "ERROR" | "ADVERTENCIA" }) {
  return nivel === "ERROR"
    ? <Insignia color="rojo">Error</Insignia>
    : <Insignia color="ambar">Advertencia</Insignia>;
}
