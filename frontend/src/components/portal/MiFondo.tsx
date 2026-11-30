// "Mi fondo": cuanto le asigno su area al trabajador, cuanto se ha descontado
// por rendiciones aprobadas, cuanto esta en revision y cuanto le queda.
// Incluye la cartola: cada movimiento con el saldo resultante.
import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Clock, Info, PiggyBank, TriangleAlert, Wallet } from "lucide-react";
import { useConteo } from "@/hooks/useConteo";
import { ETIQUETA_MOVIMIENTO, usoFondo } from "@/lib/fondosTipos";
import { fecha, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import type { FondoPortal, Rendicion } from "./modelo";

interface Entrada {
  clave: string;
  fecha: string;
  titulo: string;
  detalle: string;
  monto: number; // con signo
  enRevision?: boolean;
  doc?: string; // clave de la rendicion, para abrir su detalle
  saldo?: number;
}

export default function MiFondo({ fondo, rendiciones, onAbrir }: {
  fondo: FondoPortal;
  rendiciones: Rendicion[];
  onAbrir: (clave: string) => void;
}) {
  const [cartola, setCartola] = useState(false);
  const disponible = useConteo(fondo.disponible, 1100);
  const uso = usoFondo(fondo);
  const pctConsumido = fondo.asignado > 0 ? Math.min((fondo.consumido / fondo.asignado) * 100, 100) : 0;
  const pctRevision = fondo.asignado > 0 ? Math.min((fondo.comprometido / fondo.asignado) * 100, 100 - pctConsumido) : 0;
  const sobregiro = fondo.disponible < 0;
  const sinFondo = fondo.asignado <= 0;

  // Cartola: asignaciones (+) y rendiciones que descuentan (-), con saldo corrido
  const entradas = useMemo(() => {
    const lista: Entrada[] = [
      ...fondo.movimientos.map((m, i) => ({
        clave: `m${i}`, fecha: m.fecha, titulo: m.glosa, detalle: ETIQUETA_MOVIMIENTO[m.tipo], monto: m.monto,
      })),
      ...rendiciones
        .filter((r) => r.estado === "APROBADO" || r.estado === "PENDIENTE" || r.estado === "EN_REVISION")
        .map((r) => ({
          clave: r.clave, fecha: r.fecha, titulo: r.descripcion, detalle: r.nro, monto: -r.monto,
          enRevision: r.estado === "EN_REVISION", doc: r.clave,
        })),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha) || b.monto - a.monto);
    let saldo = 0;
    for (const e of lista) { saldo += e.monto; e.saldo = saldo; }
    return lista.reverse();
  }, [fondo.movimientos, rendiciones]);

  return (
    <section className="tarjeta overflow-hidden" aria-label="Mi fondo por rendir">
      <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Saldo */}
        <div className="fondo-marca relative overflow-hidden p-6 text-white">
          <div className="trama-lineas pointer-events-none absolute inset-0 opacity-70" />
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 animate-flotar rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex items-center gap-6">
            <Medidor consumido={pctConsumido} revision={pctRevision} uso={uso} sobregiro={sobregiro} />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.15em] text-white/70">
                <PiggyBank className="h-4 w-4" /> Saldo disponible
              </p>
              <p className={cn("font-display text-4xl font-black tabular-nums sm:text-5xl", sobregiro && "text-amber-200")}>{pesos(disponible)}</p>
              <p className="mt-1 text-sm text-white/75">
                Fondo asignado por <strong className="text-white">{fondo.area}</strong>: {pesos(fondo.asignado)}
              </p>
            </div>
          </div>
          {sobregiro && (
            <p className="relative mt-4 flex items-start gap-2 rounded-xl bg-black/20 px-3 py-2 text-xs font-medium">
              <TriangleAlert className="mt-px h-4 w-4 shrink-0 text-amber-200" />
              Rendiste más de lo asignado. Contabilidad revisará la diferencia con tu área.
            </p>
          )}
          {sinFondo && !sobregiro && (
            <p className="relative mt-4 flex items-start gap-2 rounded-xl bg-black/20 px-3 py-2 text-xs font-medium">
              <Info className="mt-px h-4 w-4 shrink-0" /> Tu área aún no te asigna fondos. Igual puedes rendir gastos.
            </p>
          )}
        </div>

        {/* Desglose */}
        <div className="flex flex-col justify-center gap-1 p-5">
          <Fila Icon={ArrowDownLeft} color="text-green-600 bg-green-50" etiqueta="Asignado por tu área" monto={fondo.asignado} signo="+" />
          <Fila Icon={ArrowUpRight} color="text-marca bg-red-50" etiqueta="Rendiciones aprobadas" monto={fondo.consumido} signo="−" />
          <Fila Icon={Clock} color="text-amber-600 bg-amber-50" etiqueta="En revisión" monto={fondo.comprometido} signo="−" />
          <div className="mt-1 flex items-center justify-between border-t-2 border-dashed pt-3">
            <span className="flex items-center gap-2 text-sm font-bold text-neutral-900"><Wallet className="h-4 w-4 text-marca" /> Te queda</span>
            <span className={cn("font-display text-xl font-extrabold tabular-nums", sobregiro ? "text-marca" : "text-neutral-900")}>{pesos(fondo.disponible)}</span>
          </div>
          {fondo.rechazado > 0 && (
            <p className="mt-1 text-[11px] text-neutral-400">Lo rechazado ({pesos(fondo.rechazado)}) no descuenta: no llegó a Contabilidad.</p>
          )}
        </div>
      </div>

      {/* Cartola */}
      <button onClick={() => setCartola((c) => !c)} aria-expanded={cartola}
        className="flex w-full items-center justify-between border-t px-5 py-3 text-sm font-semibold text-neutral-700 transition-colors hover:bg-neutral-50">
        <span>Cartola del fondo <span className="font-normal text-neutral-400">· {entradas.length} movimientos</span></span>
        <ChevronDown className={cn("h-4 w-4 text-neutral-400 transition-transform duration-300", cartola && "rotate-180")} />
      </button>
      <div className={cn("grid transition-all duration-500 ease-out", cartola ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          {entradas.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-neutral-400">Aún no hay movimientos.</p>
          ) : (
            <ol className="max-h-[420px] divide-y overflow-y-auto border-t">
              {entradas.map((e) => {
                const contenido = (
                  <>
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                      e.monto > 0 ? "bg-green-50 text-green-600" : e.enRevision ? "bg-amber-50 text-amber-600" : "bg-red-50 text-marca")}>
                      {e.monto > 0 ? <ArrowDownLeft className="h-4 w-4" /> : e.enRevision ? <Clock className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-neutral-800">{e.titulo}</span>
                      <span className="block text-xs text-neutral-400">
                        <span className="font-mono">{e.detalle}</span> · {fecha(e.fecha)}{e.enRevision && " · en revisión"}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className={cn("block text-sm font-bold tabular-nums", e.monto > 0 ? "text-green-700" : e.enRevision ? "text-amber-700" : "text-neutral-900")}>
                        {e.monto > 0 ? "+" : "−"}{pesos(Math.abs(e.monto))}
                      </span>
                      <span className="block text-[11px] tabular-nums text-neutral-400">Saldo {pesos(e.saldo)}</span>
                    </span>
                  </>
                );
                return (
                  <li key={e.clave}>
                    {e.doc ? (
                      <button onClick={() => onAbrir(e.doc!)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-red-50/40">{contenido}</button>
                    ) : (
                      <div className="flex items-center gap-3 px-5 py-2.5">{contenido}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}

function Fila({ Icon, color, etiqueta, monto, signo }: { Icon: typeof Wallet; color: string; etiqueta: string; monto: number; signo: string }) {
  const v = useConteo(monto);
  return (
    <div className="flex items-center gap-3 rounded-xl px-1 py-1.5">
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", color)}><Icon className="h-4 w-4" /></span>
      <span className="flex-1 text-sm text-neutral-600">{etiqueta}</span>
      <span className="text-sm font-semibold tabular-nums text-neutral-800">{signo} {pesos(v)}</span>
    </div>
  );
}

/** Anillo de uso del fondo: blanco = aprobado, ambar = en revision. */
function Medidor({ consumido, revision, uso, sobregiro }: { consumido: number; revision: number; uso: number; sobregiro: boolean }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const usoAnimado = useConteo(Math.round(uso), 1100);
  return (
    <div className="relative h-28 w-28 shrink-0 sm:h-32 sm:w-32">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${(consumido / 100) * c} ${c}`} className="transition-[stroke-dasharray] duration-1000 ease-out" />
        {revision > 0 && (
          <circle cx="50" cy="50" r={r} fill="none" stroke="#fcd34d" strokeWidth="9"
            strokeDasharray={`${(revision / 100) * c} ${c}`} strokeDashoffset={-(consumido / 100) * c}
            className="transition-[stroke-dasharray] duration-1000 ease-out" />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn("font-display text-2xl font-black tabular-nums", sobregiro && "text-amber-200")}>{usoAnimado}%</span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-white/70">usado</span>
      </div>
    </div>
  );
}
