// Tarjetas de indicadores. Cada una es un boton que filtra la tabla y muestra
// la cantidad de documentos, el monto que representan y su porcentaje.
import { CheckCircle2, Clock, FileStack, Send, XCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useConteo } from "@/hooks/useConteo";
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
  montos: Record<EstadoFactura, number>;
  montoErp: number;
  activo: FiltroTarjeta | null;
  onElegir: (f: FiltroTarjeta) => void;
}

export default function Indicadores(p: Props) {
  const tarjetas = [
    { id: "TODOS" as const, etiqueta: "Total documentos", valor: p.total, monto: p.monto, detalle: "Todo lo recibido", Icon: FileStack, color: "#16161a" },
    { id: "APROBADO" as const, etiqueta: "Aprobados", valor: p.aprobados, monto: p.montos.APROBADO, detalle: "Enviados al ERP", Icon: CheckCircle2, color: "#16a34a" },
    { id: "PENDIENTE" as const, etiqueta: "Con observaciones", valor: p.pendientes, monto: p.montos.PENDIENTE, detalle: "Enviados, a revisar", Icon: Clock, color: "#d97706" },
    { id: "RECHAZADO" as const, etiqueta: "Rechazados", valor: p.rechazados, monto: p.montos.RECHAZADO, detalle: "Retenidos, no enviados", Icon: XCircle, color: "#d7001f" },
    { id: "CON_ERP" as const, etiqueta: "Respondidos por el ERP", valor: p.conErp, monto: p.montoErp, detalle: "Con respuesta en el .out", Icon: Send, color: "#2563eb" },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {tarjetas.map((t, i) => (
        <Tarjeta key={t.id} {...t} total={p.total} activo={p.activo === t.id} cargando={p.cargando}
          onClick={() => p.onElegir(t.id)} retraso={i * 60} ancha={t.id === "TODOS"} />
      ))}
    </div>
  );
}

function Tarjeta({ id, etiqueta, valor, monto, detalle, Icon, color, total, activo, cargando, onClick, retraso, ancha }: {
  id: FiltroTarjeta; etiqueta: string; valor: number; monto: number; detalle: string; Icon: typeof FileStack; color: string;
  total: number; activo: boolean; cargando: boolean; onClick: () => void; retraso: number; ancha: boolean;
}) {
  const v = useConteo(valor, 800);
  const m = useConteo(monto, 1000);
  const pct = total ? Math.round((valor / total) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      disabled={cargando}
      title={id === "TODOS" ? "Quitar filtros de estado" : `Filtrar la tabla: ${etiqueta.toLowerCase()}`}
      style={{ animationDelay: `${retraso}ms`, ...(activo ? ({ "--tw-ring-color": color } as React.CSSProperties) : {}) }}
      className={cn(
        "tarjeta group relative animate-subir overflow-hidden p-4 text-left transition-all hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none",
        activo && "ring-2",
        ancha && "col-span-2 md:col-span-1",
      )}
    >
      <span className={cn("absolute inset-x-0 top-0 h-1 origin-left transition-transform duration-500", activo ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100")}
        style={{ background: color }} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold leading-tight text-neutral-500">{etiqueta}</span>
        <span className="rounded-lg p-1.5 transition-transform group-hover:scale-110" style={{ background: `${color}14` }}>
          <Icon className="h-4 w-4" style={{ color }} />
        </span>
      </div>
      {cargando ? (
        <>
          <Skeleton className="mt-2 h-8 w-16" />
          <Skeleton className="mt-2 h-3 w-24" />
        </>
      ) : (
        <>
          <div className="mt-1 font-display text-3xl font-black tabular-nums" style={{ color }}>{v}</div>
          <div className="text-sm font-semibold tabular-nums text-neutral-800">{pesos(m)}</div>
        </>
      )}
      <div className="mt-2 flex items-center gap-2">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
          <span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${cargando ? 0 : id === "TODOS" ? 100 : pct}%`, background: color }} />
        </span>
        {id !== "TODOS" && !cargando && <span className="text-[11px] font-semibold tabular-nums text-neutral-500">{pct}%</span>}
      </div>
      <div className="mt-1 truncate text-[11px] text-neutral-400">{detalle}</div>
    </button>
  );
}
