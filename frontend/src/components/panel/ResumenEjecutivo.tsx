// Banda superior del panel: lo esencial en una mirada. Monto procesado, cuanto
// llego al ERP y cuanto quedo retenido, tasa de aprobacion (anillo) y estado
// de la ultima corrida del ETL. Los botones filtran la tabla.
import { Activity, ArrowRight, CircleCheck, CircleX, Clock3, ShieldAlert, Wallet } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useConteo } from "@/hooks/useConteo";
import { duracion, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import type { ControlETL, EstadoFactura } from "./tipos";

interface Props {
  cargando: boolean;
  total: number;
  monto: number;
  enviado: number; // aprobado + con observaciones
  retenido: number; // rechazado
  conteo: Record<EstadoFactura, number>;
  documentosConHallazgos: number;
  ultimaCorrida: ControlETL | null;
  onFiltrar: (e: EstadoFactura | null) => void;
}

const ESTADO_CORRIDA: Record<string, { etiqueta: string; clase: string }> = {
  EXITOSO: { etiqueta: "Exitosa", clase: "bg-green-500" },
  CON_ERRORES: { etiqueta: "Completada con hallazgos", clase: "bg-amber-500" },
  FALLIDO: { etiqueta: "Fallida", clase: "bg-marca" },
};

function haceCuanto(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} día${d === 1 ? "" : "s"}`;
}

export default function ResumenEjecutivo(p: Props) {
  const monto = useConteo(p.monto, 1100);
  const enviado = useConteo(p.enviado, 1100);
  const retenido = useConteo(p.retenido, 1100);
  const tasa = p.total ? Math.round(((p.conteo.APROBADO + p.conteo.PENDIENTE) / p.total) * 100) : 0;
  const tasaAnimada = useConteo(tasa, 1100);
  const pctAprob = p.total ? (p.conteo.APROBADO / p.total) * 100 : 0;
  const pctObs = p.total ? (p.conteo.PENDIENTE / p.total) * 100 : 0;
  const c = p.ultimaCorrida;
  const ec = c ? ESTADO_CORRIDA[c.estado] ?? ESTADO_CORRIDA.CON_ERRORES : null;

  const R = 46;
  const C = 2 * Math.PI * R;

  return (
    <section className="fondo-marca relative overflow-hidden rounded-3xl text-white shadow-xl shadow-red-900/15" aria-label="Resumen ejecutivo">
      <div className="trama-lineas pointer-events-none absolute inset-0 opacity-60" />
      <div className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 animate-flotar rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 animate-flotar rounded-full bg-black/20 blur-3xl [animation-delay:-3s]" />

      <div className="relative grid grid-cols-[minmax(0,1fr)] gap-5 p-4 sm:p-6 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,0.9fr)] lg:items-center">
        {/* Anillo de aprobacion */}
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <div className="relative h-28 w-28 shrink-0 sm:h-36 sm:w-36">
            <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="55" cy="55" r={R} fill="none" stroke="rgb(255 255 255 / 0.16)" strokeWidth="10" />
              <circle cx="55" cy="55" r={R} fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round"
                strokeDasharray={`${p.cargando ? 0 : (pctAprob / 100) * C} ${C}`} className="transition-[stroke-dasharray] duration-1000 ease-out" />
              <circle cx="55" cy="55" r={R} fill="none" stroke="#fcd34d" strokeWidth="10"
                strokeDasharray={`${p.cargando ? 0 : (pctObs / 100) * C} ${C}`} strokeDashoffset={-(pctAprob / 100) * C}
                className="transition-[stroke-dasharray] duration-1000 ease-out" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-2xl font-black tabular-nums sm:text-3xl">{p.cargando ? "–" : `${tasaAnimada}%`}</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">al ERP</span>
            </div>
          </div>
          <div className="min-w-0 lg:hidden">
            <Monto etiqueta="Monto procesado" valor={monto} cargando={p.cargando} grande />
          </div>
        </div>

        {/* Montos */}
        <div className="min-w-0 space-y-4">
          <div className="hidden lg:block"><Monto etiqueta="Monto procesado" valor={monto} cargando={p.cargando} grande /></div>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => p.onFiltrar("APROBADO")} className="group rounded-2xl bg-white/10 p-3 text-left ring-1 ring-white/15 backdrop-blur-sm transition-all hover:bg-white/20">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/70"><CircleCheck className="h-3.5 w-3.5" /> Enviado al ERP</span>
              {p.cargando ? <Skeleton className="mt-1 h-6 w-24 bg-white/20" /> : <span className="block truncate font-display text-base font-extrabold tabular-nums sm:text-xl">{pesos(enviado)}</span>}
              <span className="flex items-center gap-1 text-[11px] text-white/60">{p.conteo.APROBADO + p.conteo.PENDIENTE} documentos <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" /></span>
            </button>
            <button onClick={() => p.onFiltrar("RECHAZADO")} className="group rounded-2xl bg-black/15 p-3 text-left ring-1 ring-white/10 backdrop-blur-sm transition-all hover:bg-black/25">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/70"><CircleX className="h-3.5 w-3.5" /> Retenido</span>
              {p.cargando ? <Skeleton className="mt-1 h-6 w-24 bg-white/20" /> : <span className="block truncate font-display text-base font-extrabold tabular-nums sm:text-xl">{pesos(retenido)}</span>}
              <span className="flex items-center gap-1 text-[11px] text-white/60">{p.conteo.RECHAZADO} por corregir <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" /></span>
            </button>
          </div>
        </div>

        {/* Estado del proceso */}
        <div className="space-y-2.5 rounded-2xl bg-white p-4 text-neutral-800 shadow-lg shadow-black/10">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-marca"><Activity className="h-3.5 w-3.5" /> Estado del proceso</p>
          {c && ec ? (
            <>
              <div className="flex items-center gap-2">
                <span className={cn("h-2.5 w-2.5 rounded-full ring-4 ring-neutral-100", ec.clase)} />
                <span className="text-sm font-semibold">Última corrida {ec.etiqueta.toLowerCase()}</span>
                <span className="ml-auto text-[11px] text-neutral-400">{haceCuanto(c.fechaEjecucion)}</span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <Dato Icon={Wallet} etiqueta="Registros" valor={String(c.registrosProcesados)} />
                <Dato Icon={Clock3} etiqueta="Duración" valor={duracion(c.duracionMs)} />
                <Dato Icon={ShieldAlert} etiqueta="Con hallazgos" valor={String(p.documentosConHallazgos)} />
              </dl>
            </>
          ) : p.cargando ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <p className="text-xs text-neutral-500">El ETL aún no registra corridas.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function Monto({ etiqueta, valor, cargando, grande }: { etiqueta: string; valor: number; cargando: boolean; grande?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/70">{etiqueta}</p>
      {cargando ? <Skeleton className="mt-1 h-10 w-48 bg-white/20" /> : (
        <p className={cn("font-display font-black tabular-nums leading-tight", grande ? "text-[1.7rem] sm:text-5xl" : "text-xl")}>{pesos(valor)}</p>
      )}
    </div>
  );
}

function Dato({ Icon, etiqueta, valor }: { Icon: typeof Wallet; etiqueta: string; valor: string }) {
  return (
    <div className="rounded-xl bg-neutral-50 px-1 py-2">
      <Icon className="mx-auto h-3.5 w-3.5 text-neutral-400" />
      <dd className="text-sm font-bold tabular-nums">{valor}</dd>
      <dt className="text-[10px] text-neutral-500">{etiqueta}</dt>
    </div>
  );
}
