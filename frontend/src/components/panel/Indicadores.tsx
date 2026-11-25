// Tarjetas de indicadores. Cada una es un boton que filtra la tabla.
import { CheckCircle2, Clock, FileStack, Send, XCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { pesos } from "@/lib/formato";
import { EstadoFactura } from "./tipos";

export type FiltroTarjeta = "TODOS" | EstadoFactura | "CON_ERP";

interface Props {
  cargando: boolean;
  total: number;
  monto: number;
  aprobados: number;
  pendientes: number;
  rechazados: number;
  conErp: number;
  activo: FiltroTarjeta | null;
  onElegir: (f: FiltroTarjeta) => void;
}

export default function Indicadores(p: Props) {
  const tarjetas = [
    { id: "TODOS" as const, etiqueta: "Total documentos", valor: p.total, detalle: `Monto ${pesos(p.monto)}`, Icon: FileStack, color: "text-slate-700", anillo: "ring-slate-400", fondo: "bg-slate-100" },
    { id: "APROBADO" as const, etiqueta: "Aprobados", valor: p.aprobados, detalle: "Enviados al ERP", Icon: CheckCircle2, color: "text-green-700", anillo: "ring-green-500", fondo: "bg-green-50" },
    { id: "PENDIENTE" as const, etiqueta: "Pendientes", valor: p.pendientes, detalle: "Con observaciones", Icon: Clock, color: "text-amber-700", anillo: "ring-amber-500", fondo: "bg-amber-50" },
    { id: "RECHAZADO" as const, etiqueta: "Rechazados", valor: p.rechazados, detalle: "Retenidos, no enviados", Icon: XCircle, color: "text-red-700", anillo: "ring-red-500", fondo: "bg-red-50" },
    { id: "CON_ERP" as const, etiqueta: "Con respuesta del ERP", valor: p.conErp, detalle: "Respondidos por el ERP", Icon: Send, color: "text-blue-700", anillo: "ring-blue-500", fondo: "bg-blue-50" },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {tarjetas.map((t) => {
        const activo = p.activo === t.id;
        const pct = p.total ? Math.round((t.valor / p.total) * 100) : 0;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => p.onElegir(t.id)}
            aria-pressed={activo}
            disabled={p.cargando}
            title={t.id === "TODOS" ? "Quitar filtros de estado" : `Filtrar la tabla: ${t.etiqueta.toLowerCase()}`}
            className={cn(
              "group rounded-xl border bg-white p-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none",
              activo && `ring-2 ${t.anillo}`,
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium leading-tight text-slate-500">{t.etiqueta}</span>
              <span className={cn("rounded-md p-1.5", t.fondo)}><t.Icon className={cn("h-4 w-4", t.color)} /></span>
            </div>
            {p.cargando ? (
              <Skeleton className="mt-2 h-7 w-16" />
            ) : (
              <div className={cn("mt-1 text-2xl font-bold tabular-nums", t.color)}>{t.valor}</div>
            )}
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
              <span className="truncate">{t.detalle}</span>
              {t.id !== "TODOS" && !p.cargando && <span className="tabular-nums">{pct}%</span>}
            </div>
          </button>
        );
      })}
    </div>
  );
}
