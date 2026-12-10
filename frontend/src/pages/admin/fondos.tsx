// /admin/fondos — fondos por rendir de cada area.
// Cada area tiene un presupuesto y una reserva de emergencia, y los reparte
// entre sus trabajadores. Lo que el ETL aprueba descuenta del saldo del
// trabajador; lo rechazado no. Si lo aprobado supera lo entregado, la
// diferencia se le debe reembolsar a su cuenta bancaria.
// Admin: cambia presupuestos y reservas, registra asignaciones, devoluciones,
// ajustes, fondos de emergencia y reembolsos, y ve los datos bancarios.
// Viewer: solo consulta (sin datos bancarios).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  ArrowDownLeft, ArrowUpRight, Building2, Check, Clock, HandCoins, Landmark, Loader2, Pencil, PiggyBank, RefreshCw,
  Scale, Search, Siren, TriangleAlert, Undo2, Users, Wallet, X,
} from "lucide-react";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorCarga, Insignia, SinDatos } from "@/components/panel/Estados";
import { useConteo } from "@/hooks/useConteo";
import { entregado, ETIQUETA_CUENTA, ETIQUETA_MOVIMIENTO, SaldoFondo, TipoCuentaBancaria, TipoMovimiento, usoFondo } from "@/lib/fondosTipos";
import { plural, pesos } from "@/lib/formato";
import { enmascararRut, formatearRut } from "@/lib/rut";
import { cn } from "@/lib/utils";

interface TrabajadorFondo extends SaldoFondo {
  rut: string; nombre: string; cargo: string; centroCosto: string;
  cuenta: "ACTIVA" | "DESACTIVADA" | "SIN_CUENTA";
  tieneBanco: boolean;
}
interface AreaFondo extends SaldoFondo {
  nombre: string; centroCosto: string; presupuesto: number; sinAsignar: number; actualizadoEn: string;
  fondoEmergencia: number; emergenciaLibre: number;
  trabajadores: TrabajadorFondo[];
}
interface Movimiento {
  id: string; rut: string; nombre: string; area: string; tipo: TipoMovimiento; monto: number;
  glosa: string; creadoPor: string; creadoEn: string;
}
interface Diagnostico { documentos: number; sinRut: number }
interface Datos { areas: AreaFondo[]; movimientos: Movimiento[]; diagnostico: Diagnostico }
interface DatosBanco {
  banco: string; tipoCuenta: TipoCuentaBancaria; numeroCuenta: string; titular: string; rutTitular: string; correoAviso: string;
}

// Colores de los segmentos de presupuesto
const SEG = {
  consumido: { color: "var(--marca)", etiqueta: "Rendido (enviado al ERP)" },
  comprometido: { color: "#f59e0b", etiqueta: "En revisión" },
  disponible: { color: "#ff95a2", etiqueta: "Saldo en trabajadores" },
  sinAsignar: { color: "#e6e6ea", etiqueta: "Sin asignar" },
} as const;

const iniciales = (n: string) => n.split(" ").slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export default function PaginaFondos() {
  const { data: session } = useSession();
  const esAdmin = (session?.user as { role?: string } | undefined)?.role === "admin";
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recargando, setRecargando] = useState(false);
  const [areaSel, setAreaSel] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [mover, setMover] = useState<{ t: TrabajadorFondo; area: AreaFondo; tipo?: TipoMovimiento } | null>(null);
  const [destacado, setDestacado] = useState<string | null>(null);

  const cargar = useCallback(async (silencioso = false) => {
    if (silencioso) setRecargando(true);
    setError(null);
    try {
      const res = await fetch("/api/fondos", { cache: "no-store" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? `El servidor respondió ${res.status}`);
      setDatos(d);
      setAreaSel((a) => a ?? d.areas?.[0]?.nombre ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRecargando(false);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const totales = useMemo(() => {
    const t = {
      presupuesto: 0, asignado: 0, consumido: 0, comprometido: 0, disponible: 0, sinAsignar: 0, trabajadores: 0,
      emergencia: 0, porReembolsar: 0, deudores: 0, deudoresSinBanco: 0,
    };
    for (const a of datos?.areas ?? []) {
      t.presupuesto += a.presupuesto; t.asignado += a.asignado; t.consumido += a.consumido;
      t.comprometido += a.comprometido; t.disponible += Math.max(a.disponible, 0); t.sinAsignar += Math.max(a.sinAsignar, 0);
      t.trabajadores += a.trabajadores.length; t.emergencia += a.emergencia; t.porReembolsar += a.porReembolsar;
      for (const w of a.trabajadores) if (w.porReembolsar > 0) { t.deudores++; if (!w.tieneBanco) t.deudoresSinBanco++; }
    }
    return t;
  }, [datos]);
  const diag = datos?.diagnostico;

  const area = datos?.areas.find((a) => a.nombre === areaSel) ?? null;
  const trabajadores = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return (area?.trabajadores ?? []).filter((t) => !q || t.nombre.toLowerCase().includes(q) || t.cargo.toLowerCase().includes(q));
  }, [area, buscar]);

  const alGuardar = (rut: string) => {
    setMover(null);
    setDestacado(rut);
    setTimeout(() => setDestacado(null), 2400);
    cargar(true);
  };

  return (
    <AdminLayout
      title="Fondos por área"
      subtitle="Presupuesto de cada área, lo asignado a cada trabajador y su saldo según lo aprobado."
      actions={
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => cargar(true)} disabled={recargando || !datos}>
          <RefreshCw className={cn("h-4 w-4", recargando && "animate-spin")} /> Actualizar
        </Button>
      }
    >
      {error && !datos ? (
        <div className="tarjeta"><ErrorCarga mensaje={error} onReintentar={() => cargar()} /></div>
      ) : (
        <div className="space-y-5">
          {/* Diagnostico: datos que hacen que los saldos no cuadren */}
          {/* Un documento suelto sin RUT es un caso de error normal (lo rechaza el ETL);
              la mitad o mas sin RUT indica una base poblada con un ETL antiguo. */}
          {diag && (diag.documentos === 0 || diag.sinRut * 2 >= diag.documentos) && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="status">
              <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <p className="font-semibold">Los saldos no reflejan lo rendido</p>
                {diag.documentos === 0 ? (
                  <p>No hay documentos publicados: lo rendido aún no descuenta de nadie. Ejecuta el ETL contra esta base (<code className="rounded bg-amber-100 px-1">python src/etl_aux_erp.py --una-vez --limpiar-panel</code>).</p>
                ) : (
                  <p>{diag.sinRut} de {diag.documentos} documentos no tienen el RUT de quien rindió, así que no descuentan de ningún fondo. La base se pobló con una versión anterior del ETL: vuelve a ejecutarlo con <code className="rounded bg-amber-100 px-1">--limpiar-panel</code>.</p>
                )}
              </div>
            </div>
          )}

          {/* Reembolsos pendientes */}
          {totales.porReembolsar > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
              <HandCoins className="h-5 w-5 shrink-0 text-sky-700" />
              <p className="flex-1">
                Se deben <strong>{pesos(totales.porReembolsar)}</strong> a {totales.deudores} trabajador{totales.deudores > 1 ? "es" : ""} que gastaron más de lo entregado.
                {totales.deudoresSinBanco > 0 && <> {totales.deudoresSinBanco} aún no registra{totales.deudoresSinBanco > 1 ? "n" : ""} su cuenta bancaria.</>}
              </p>
            </div>
          )}

          {/* Resumen general */}
          <section className="fondo-marca relative overflow-hidden rounded-3xl p-5 text-white shadow-xl shadow-red-900/15 sm:p-6">
            <div className="trama-lineas pointer-events-none absolute inset-0 opacity-60" />
            <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 animate-flotar rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Kpi etiqueta="Presupuesto total" valor={totales.presupuesto} Icon={Building2} detalle={`${datos?.areas.length ?? "–"} áreas`} cargando={!datos} />
              <Kpi etiqueta="Asignado a trabajadores" valor={totales.asignado} Icon={HandCoins} detalle={`${plural(totales.trabajadores, "trabajador")} · ${pesos(totales.emergencia)} de emergencia`} cargando={!datos} />
              <Kpi etiqueta="Rendido y enviado al ERP" valor={totales.consumido} Icon={ArrowUpRight} detalle={`${pesos(totales.comprometido)} en revisión`} cargando={!datos} />
              <Kpi etiqueta="Sin asignar" valor={totales.sinAsignar} Icon={PiggyBank} detalle="Disponible para repartir" cargando={!datos} />
            </div>
            {datos && totales.presupuesto > 0 && (
              <div className="relative mt-5">
                <BarraSegmentos base={totales.presupuesto} claro
                  valores={{ consumido: totales.consumido, comprometido: totales.comprometido, disponible: totales.disponible, sinAsignar: totales.sinAsignar }} />
              </div>
            )}
          </section>

          {/* Areas */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-neutral-900">Áreas</h2>
              <Leyenda />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {!datos
                ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-2xl" />)
                : datos.areas.map((a, i) => (
                  <TarjetaArea key={a.nombre} a={a} activa={a.nombre === areaSel} esAdmin={esAdmin} retraso={i * 70}
                    onElegir={() => setAreaSel(a.nombre)} onGuardado={() => cargar(true)} />
                ))}
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
            {/* Trabajadores del area */}
            <section className="tarjeta overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 border-b p-4">
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-neutral-900">
                    <Users className="h-5 w-5 text-marca" /> {area ? `Trabajadores de ${area.nombre}` : "Trabajadores"}
                  </h2>
                  {area && <p className="text-xs text-neutral-500">CeCo {area.centroCosto} · {pesos(area.sinAsignar)} sin asignar en el área</p>}
                </div>
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                  <Input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre o cargo…" className="h-9 pl-8" aria-label="Buscar trabajador" />
                </div>
              </div>
              {!datos ? (
                <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
              ) : trabajadores.length === 0 ? (
                <SinDatos titulo="Sin trabajadores para mostrar" />
              ) : (
                <ul className="divide-y">
                  {trabajadores.map((t) => (
                    <FilaTrabajador key={t.rut} t={t} esAdmin={esAdmin} destacado={destacado === t.rut}
                      onMover={() => area && setMover({ t, area })}
                      onReembolsar={() => area && setMover({ t, area, tipo: "REEMBOLSO" })} />
                  ))}
                </ul>
              )}
            </section>

            {/* Movimientos recientes */}
            <section className="tarjeta overflow-hidden xl:self-start">
              <div className="border-b p-4">
                <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-neutral-900"><Clock className="h-5 w-5 text-marca" /> Últimos movimientos</h2>
                <p className="text-xs text-neutral-500">Asignaciones, devoluciones, ajustes, emergencias y reembolsos.</p>
              </div>
              {!datos ? (
                <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
              ) : datos.movimientos.length === 0 ? (
                <SinDatos titulo="Aún no hay movimientos" />
              ) : (
                <ol className="relative max-h-[560px] space-y-0 overflow-y-auto p-4">
                  <span className="absolute bottom-6 left-[29px] top-6 w-px bg-neutral-200" />
                  {datos.movimientos.map((m) => (
                    <li key={m.id} className="relative flex gap-3 py-2">
                      <span className={cn("relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white",
                        m.monto > 0 ? "bg-green-100 text-green-700" : "bg-red-100 text-marca")}>
                        {m.monto > 0 ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-neutral-800">{m.nombre}</p>
                          <p className={cn("shrink-0 text-sm font-bold tabular-nums", m.monto > 0 ? "text-green-700" : "text-marca")}>
                            {m.monto > 0 ? "+" : "−"}{pesos(Math.abs(m.monto))}
                          </p>
                        </div>
                        <p className="truncate text-xs text-neutral-500">{ETIQUETA_MOVIMIENTO[m.tipo]} · {m.glosa}</p>
                        <p className="text-[11px] text-neutral-400">{new Date(m.creadoEn).toLocaleDateString("es-CL")} · {m.creadoPor} · {m.area}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </div>
      )}

      <DialogoMovimiento datos={mover} onCerrar={() => setMover(null)} onGuardado={alGuardar} />
    </AdminLayout>
  );
}

function Kpi({ etiqueta, valor, Icon, detalle, cargando }: { etiqueta: string; valor: number; Icon: typeof Wallet; detalle: string; cargando: boolean }) {
  const v = useConteo(valor, 1000);
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/70"><Icon className="h-3.5 w-3.5" /> {etiqueta}</p>
      {cargando ? <Skeleton className="mt-1 h-8 w-32 bg-white/20" /> : (
        <p className="truncate font-display text-xl font-black tabular-nums sm:text-3xl">{pesos(v)}</p>
      )}
      <p className="truncate text-xs text-white/65">{detalle}</p>
    </div>
  );
}

function Leyenda() {
  return (
    <ul className="hidden flex-wrap items-center gap-3 text-[11px] text-neutral-500 md:flex">
      {Object.values(SEG).map((s) => (
        <li key={s.etiqueta} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.etiqueta}</li>
      ))}
    </ul>
  );
}

function BarraSegmentos({ base, valores, claro }: { base: number; valores: Record<keyof typeof SEG, number>; claro?: boolean }) {
  return (
    <div className={cn("flex h-3 w-full overflow-hidden rounded-full", claro ? "bg-white/20" : "bg-neutral-100")}>
      {(Object.keys(SEG) as (keyof typeof SEG)[]).map((k) => {
        const pct = base > 0 ? Math.max(0, (valores[k] / base) * 100) : 0;
        if (pct <= 0) return null;
        const color = claro ? { consumido: "#ffffff", comprometido: "#fcd34d", disponible: "rgb(255 255 255 / 0.5)", sinAsignar: "rgb(255 255 255 / 0.15)" }[k] : SEG[k].color;
        return (
          <span key={k} title={`${SEG[k].etiqueta}: ${pesos(valores[k])}`} className="h-full transition-[width] duration-700 ease-out first:rounded-l-full last:rounded-r-full"
            style={{ width: `${pct}%`, background: color }} />
        );
      })}
    </div>
  );
}

function TarjetaArea({ a, activa, esAdmin, retraso, onElegir, onGuardado }: {
  a: AreaFondo; activa: boolean; esAdmin: boolean; retraso: number; onElegir: () => void; onGuardado: () => void;
}) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(String(a.presupuesto));
  const [editandoReserva, setEditandoReserva] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const uso = a.presupuesto > 0 ? Math.round(((a.consumido + a.comprometido) / a.presupuesto) * 100) : 0;
  const usoAnimado = useConteo(uso, 1000);

  const guardarCampo = async (campo: "presupuesto" | "fondoEmergencia", monto: number) => {
    setGuardando(true);
    try {
      const res = await fetch("/api/fondos/areas", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: a.nombre, [campo]: monto }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.error ?? "No se pudo guardar"); return false; }
      toast.success(`${campo === "presupuesto" ? "Presupuesto" : "Reserva de emergencia"} de ${a.nombre} actualizado`, { description: pesos(d[campo]) });
      onGuardado();
      return true;
    } finally {
      setGuardando(false);
    }
  };
  const guardar = async () => { if (await guardarCampo("presupuesto", Number(valor.replace(/\D/g, "")))) setEditando(false); };

  return (
    <div role="button" tabIndex={0} onClick={onElegir} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && onElegir()}
      aria-pressed={activa} style={{ animationDelay: `${retraso}ms` }}
      className={cn("tarjeta group relative animate-subir cursor-pointer overflow-hidden p-4 text-left transition-all hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300",
        activa && "ring-2 ring-marca")}>
      <span className={cn("absolute inset-x-0 top-0 h-1 transition-colors", activa ? "bg-marca" : "bg-transparent group-hover:bg-red-200")} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-extrabold text-neutral-900">{a.nombre}</p>
          <p className="text-[11px] text-neutral-400">CeCo {a.centroCosto} · {plural(a.trabajadores.length, "trabajador")}</p>
        </div>
        <div className="relative h-12 w-12 shrink-0">
          <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="18" cy="18" r="15" fill="none" stroke="#f3f3f5" strokeWidth="4" />
            <circle cx="18" cy="18" r="15" fill="none" stroke="var(--marca)" strokeWidth="4" strokeLinecap="round"
              strokeDasharray={`${Math.min(uso, 100) * 0.9425} 94.25`} className="transition-[stroke-dasharray] duration-1000 ease-out" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums text-neutral-700">{usoAnimado}%</span>
        </div>
      </div>

      <div className="mt-3" onClick={(e) => editando && e.stopPropagation()}>
        <p className="text-[11px] font-medium text-neutral-500">Presupuesto</p>
        {editando ? (
          <div className="mt-1 flex items-center gap-1.5">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-neutral-400">$</span>
              <Input autoFocus inputMode="numeric" className="h-9 pl-5 text-right font-semibold tabular-nums"
                value={Number(valor.replace(/\D/g, "") || 0).toLocaleString("es-CL")}
                onChange={(e) => setValor(e.target.value.replace(/\D/g, "").slice(0, 10))}
                onKeyDown={(e) => { if (e.key === "Enter") guardar(); if (e.key === "Escape") setEditando(false); }} />
            </div>
            <Button size="icon" className="h-9 w-9 shrink-0" onClick={guardar} disabled={guardando} aria-label="Guardar presupuesto">
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            </Button>
            <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={() => { setEditando(false); setValor(String(a.presupuesto)); }} aria-label="Cancelar">
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <p className="font-display text-2xl font-black tabular-nums text-neutral-900">{pesos(a.presupuesto)}</p>
            {esAdmin && (
              <button onClick={(e) => { e.stopPropagation(); setValor(String(a.presupuesto)); setEditando(true); }}
                className="rounded-md p-1 text-neutral-400 opacity-0 transition-opacity hover:bg-neutral-100 hover:text-marca focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={`Editar presupuesto de ${a.nombre}`} title="Editar presupuesto">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-3">
        <BarraSegmentos base={a.presupuesto} valores={{
          consumido: a.consumido, comprometido: a.comprometido, disponible: Math.max(a.disponible, 0), sinAsignar: Math.max(a.sinAsignar, 0),
        }} />
        <div className="mt-2 grid grid-cols-2 gap-x-3 text-[11px]">
          <span className="text-neutral-500">Rendido <strong className="tabular-nums text-neutral-800">{pesos(a.consumido)}</strong></span>
          <span className="text-right text-neutral-500">Sin asignar <strong className="tabular-nums text-neutral-800">{pesos(a.sinAsignar)}</strong></span>
        </div>
      </div>

      {/* Reserva de emergencia */}
      <div className="mt-3 border-t border-dashed pt-2.5" onClick={(e) => editandoReserva && e.stopPropagation()}>
        {editandoReserva ? (
          <EditorMonto inicial={a.fondoEmergencia} guardando={guardando} etiqueta="reserva de emergencia"
            onGuardar={async (m) => { if (await guardarCampo("fondoEmergencia", m)) setEditandoReserva(false); }}
            onCancelar={() => setEditandoReserva(false)} />
        ) : (
          <div className="flex items-center gap-2 text-[11px] text-neutral-500">
            <Siren className="h-3.5 w-3.5 text-violet-500" />
            <span className="flex-1">Emergencia <strong className="tabular-nums text-neutral-800">{pesos(a.emergencia)}</strong> de {pesos(a.fondoEmergencia)}</span>
            {esAdmin && (
              <button onClick={(e) => { e.stopPropagation(); setEditandoReserva(true); }}
                className="rounded-md p-1 text-neutral-400 opacity-0 transition-opacity hover:bg-neutral-100 hover:text-marca focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={`Editar reserva de emergencia de ${a.nombre}`} title="Editar reserva de emergencia">
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function EditorMonto({ inicial, guardando, etiqueta, onGuardar, onCancelar }: {
  inicial: number; guardando: boolean; etiqueta: string; onGuardar: (m: number) => void; onCancelar: () => void;
}) {
  const [v, setV] = useState(String(Math.round(inicial)));
  const monto = Number(v || 0);
  return (
    <div className="flex items-center gap-1.5">
      <div className="relative flex-1">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-neutral-400">$</span>
        <Input autoFocus inputMode="numeric" className="h-8 pl-5 text-right text-sm font-semibold tabular-nums" aria-label={etiqueta}
          value={monto.toLocaleString("es-CL")} onChange={(e) => setV(e.target.value.replace(/\D/g, "").slice(0, 10))}
          onKeyDown={(e) => { if (e.key === "Enter") onGuardar(monto); if (e.key === "Escape") onCancelar(); }} />
      </div>
      <Button size="icon" className="h-8 w-8 shrink-0" onClick={() => onGuardar(monto)} disabled={guardando} aria-label={`Guardar ${etiqueta}`}>
        {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      </Button>
      <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={onCancelar} aria-label="Cancelar"><X className="h-4 w-4" /></Button>
    </div>
  );
}

function FilaTrabajador({ t, esAdmin, destacado, onMover, onReembolsar }: {
  t: TrabajadorFondo; esAdmin: boolean; destacado: boolean; onMover: () => void; onReembolsar: () => void;
}) {
  const uso = usoFondo(t);
  const base = entregado(t);
  const pctConsumido = base > 0 ? Math.min((t.consumido / base) * 100, 100) : 0;
  const pctRevision = base > 0 ? Math.min((t.comprometido / base) * 100, 100 - pctConsumido) : 0;
  const sobregiro = t.disponible < 0;
  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors duration-700 sm:flex-nowrap", destacado ? "bg-green-50" : "hover:bg-neutral-50")}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-xs font-bold text-marca ring-1 ring-red-100">{iniciales(t.nombre)}</span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm font-semibold text-neutral-900">{t.nombre}</p>
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
          <span>{t.cargo}</span>
          <span className="font-mono text-neutral-400">{enmascararRut(t.rut)}</span>
          {t.cuenta === "SIN_CUENTA" && <Insignia color="gris" className="px-1.5 py-0 text-[10px]">Sin cuenta</Insignia>}
          {t.cuenta === "DESACTIVADA" && <Insignia color="ambar" className="px-1.5 py-0 text-[10px]">Cuenta desactivada</Insignia>}
          {t.emergencia > 0 && <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-violet-700"><Siren className="h-3 w-3" /> {pesos(t.emergencia)}</span>}
        </p>
        {t.porReembolsar > 0 && (
          <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-sky-700">
            <HandCoins className="h-3.5 w-3.5" /> Se le deben {pesos(t.porReembolsar)}
            {!t.tieneBanco && <span className="font-normal text-amber-700">· sin cuenta bancaria</span>}
          </p>
        )}
      </div>
      <div className="order-last w-full sm:order-none sm:w-48">
        <div className="flex h-2 overflow-hidden rounded-full bg-neutral-100" title={`Usado ${Math.round(uso)}%`}>
          <span className="h-full bg-marca transition-[width] duration-700" style={{ width: `${pctConsumido}%` }} />
          <span className="h-full bg-amber-400 transition-[width] duration-700" style={{ width: `${pctRevision}%` }} />
        </div>
        <p className="mt-1 flex justify-between text-[11px] text-neutral-500">
          <span>{pesos(t.consumido)} de {pesos(base)}</span>
          <span className={cn("font-semibold tabular-nums", uso > 100 ? "text-marca" : uso > 80 ? "text-amber-700" : "text-neutral-600")}>{Math.round(uso)}%</span>
        </p>
      </div>
      <div className="w-28 text-right">
        <p className="text-[11px] text-neutral-400">Disponible</p>
        <p className={cn("font-display text-base font-extrabold tabular-nums", sobregiro ? "text-marca" : "text-neutral-900")}>
          {sobregiro && <TriangleAlert className="mr-1 inline h-3.5 w-3.5" />}{pesos(t.disponible)}
        </p>
      </div>
      {esAdmin && (
        <div className="flex shrink-0 gap-1.5">
          {t.porReembolsar > 0 && (
            <Button size="sm" variant="outline" className="gap-1.5 border-sky-200 text-sky-700 hover:bg-sky-50" onClick={onReembolsar} disabled={!t.tieneBanco}
              title={t.tieneBanco ? "Registrar el reembolso" : "El trabajador aún no registra su cuenta bancaria en el portal"}>
              <Landmark className="h-4 w-4" /> Reembolsar
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1.5 border-red-200 text-marca hover:bg-red-50 hover:text-red-700" onClick={onMover}>
            <HandCoins className="h-4 w-4" /> Mover fondos
          </Button>
        </div>
      )}
    </li>
  );
}

const TIPOS: { id: TipoMovimiento; titulo: string; texto: string; Icon: typeof Wallet }[] = [
  { id: "ASIGNACION", titulo: "Asignar", texto: "Entregar fondos del área", Icon: ArrowDownLeft },
  { id: "DEVOLUCION", titulo: "Devolución", texto: "El trabajador devuelve saldo", Icon: Undo2 },
  { id: "AJUSTE", titulo: "Ajuste", texto: "Corregir (+ o −)", Icon: Scale },
  { id: "EMERGENCIA", titulo: "Emergencia", texto: "Desde la reserva del área", Icon: Siren },
  { id: "REEMBOLSO", titulo: "Reembolso", texto: "Devolver lo que puso de su bolsillo", Icon: Landmark },
];
const RAPIDOS = [50_000, 100_000, 250_000, 500_000];
const GLOSAS: Record<TipoMovimiento, string[]> = {
  ASIGNACION: ["Fondo por rendir del mes", "Refuerzo por actividad en terreno", "Fondo para evento"],
  DEVOLUCION: ["Devolución de saldo no utilizado", "Cierre de fondo del mes"],
  AJUSTE: ["Corrección de asignación", "Regularización con Tesorería"],
  EMERGENCIA: ["Emergencia: reparación en terreno", "Emergencia: traslado imprevisto", "Emergencia: compra urgente de insumos"],
  REEMBOLSO: ["Reembolso por transferencia", "Reembolso de gastos sobre el fondo"],
};

function DialogoMovimiento({ datos, onCerrar, onGuardado }: {
  datos: { t: TrabajadorFondo; area: AreaFondo; tipo?: TipoMovimiento } | null; onCerrar: () => void; onGuardado: (rut: string) => void;
}) {
  const [tipo, setTipo] = useState<TipoMovimiento>("ASIGNACION");
  const [monto, setMonto] = useState(0);
  const [negativo, setNegativo] = useState(false);
  const [glosa, setGlosa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banco, setBanco] = useState<DatosBanco | null | "cargando">(null);

  useEffect(() => {
    if (!datos) return;
    const inicial = datos.tipo ?? "ASIGNACION";
    setTipo(inicial); setNegativo(false); setError(null);
    setMonto(inicial === "REEMBOLSO" ? Math.round(datos.t.porReembolsar) : 0);
    setGlosa(inicial === "REEMBOLSO" ? GLOSAS.REEMBOLSO[0] : "");
    setBanco(null);
  }, [datos]);

  // Datos bancarios completos: solo admin, solo al registrar un reembolso
  const rutBanco = datos && tipo === "REEMBOLSO" && datos.t.tieneBanco ? datos.t.rut : null;
  useEffect(() => {
    if (!rutBanco) return;
    let vigente = true;
    setBanco("cargando");
    fetch(`/api/fondos/banco/${encodeURIComponent(rutBanco)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => vigente && setBanco(b))
      .catch(() => vigente && setBanco(null));
    return () => { vigente = false; };
  }, [rutBanco]);

  const t = datos?.t;
  const a = datos?.area;
  const delta = tipo === "DEVOLUCION" || (tipo === "AJUSTE" && negativo) ? -monto : monto;
  const regular = tipo === "ASIGNACION" || tipo === "DEVOLUCION" || tipo === "AJUSTE";
  const saldoDespues = (t?.disponible ?? 0) + delta;
  // Segundo indicador: de donde sale el dinero segun el tipo
  const fuente = !t || !a ? null
    : tipo === "EMERGENCIA" ? { etiqueta: `Reserva de emergencia de ${a.nombre}`, antes: a.emergenciaLibre, despues: a.emergenciaLibre - delta }
    : tipo === "REEMBOLSO" ? { etiqueta: "Se le debe al trabajador", antes: t.porReembolsar, despues: t.porReembolsar - delta }
    : { etiqueta: `Sin asignar en ${a.nombre}`, antes: a.sinAsignar, despues: a.sinAsignar - (regular ? delta : 0) };
  const problema = !t || !a ? null
    : monto <= 0 ? "Ingresa un monto."
    : tipo === "EMERGENCIA" && delta > a.emergenciaLibre ? `La reserva de emergencia solo tiene ${pesos(a.emergenciaLibre)} disponibles.`
    : tipo === "REEMBOLSO" && !t.tieneBanco ? "El trabajador aún no registra su cuenta bancaria en el portal."
    : tipo === "REEMBOLSO" && delta > t.porReembolsar ? `Solo se le deben ${pesos(t.porReembolsar)}.`
    : regular && delta > 0 && delta > a.sinAsignar ? `El área solo tiene ${pesos(a.sinAsignar)} sin asignar.`
    : delta < 0 && -delta > t.disponible ? `El saldo disponible es ${pesos(t.disponible)}.`
    : glosa.trim().length < 3 ? "Agrega una glosa." : null;

  const antes = useConteo(t?.disponible ?? 0, 400);
  const despues = useConteo(saldoDespues, 500);

  const guardar = async () => {
    if (!t || problema) return;
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch("/api/fondos/movimientos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rut: t.rut, tipo, monto: tipo === "AJUSTE" ? delta : monto, glosa }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(d.error ?? "No se pudo registrar el movimiento."); return; }
      toast.success(`Movimiento registrado: ${ETIQUETA_MOVIMIENTO[tipo].toLowerCase()}`, { description: `${t.nombre}: saldo ${pesos(d.saldo?.disponible)}` });
      onGuardado(t.rut);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={!!datos} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-extrabold">Mover fondos</DialogTitle>
          <DialogDescription>{t?.nombre} · {t?.cargo} · {a?.nombre}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Tipo de movimiento">
          {TIPOS.filter((x) => x.id !== "REEMBOLSO" || (t?.porReembolsar ?? 0) > 0).map(({ id, titulo, texto, Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={tipo === id}
              onClick={() => { setTipo(id); setError(null); if (id === "REEMBOLSO" && t) { setMonto(Math.round(t.porReembolsar)); setGlosa(GLOSAS.REEMBOLSO[0]); } }}
              className={cn("flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-all",
                tipo === id ? "border-marca bg-red-50 ring-2 ring-red-100" : "hover:bg-neutral-50")}>
              <Icon className={cn("h-4 w-4", tipo === id ? "text-marca" : "text-neutral-400")} />
              <span className="text-sm font-semibold">{titulo}</span>
              <span className="text-[10px] leading-tight text-neutral-500">{texto}</span>
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            {tipo === "AJUSTE" && (
              <div className="flex shrink-0 overflow-hidden rounded-lg border">
                {[false, true].map((neg) => (
                  <button key={String(neg)} type="button" onClick={() => setNegativo(neg)}
                    className={cn("h-11 w-10 text-lg font-bold transition-colors", negativo === neg ? "bg-marca text-white" : "text-neutral-500 hover:bg-neutral-50")}
                    aria-label={neg ? "Restar" : "Sumar"}>{neg ? "−" : "+"}</button>
                ))}
              </div>
            )}
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">$</span>
              <Input inputMode="numeric" autoFocus className="h-11 pl-6 text-right font-display text-xl font-extrabold tabular-nums" placeholder="0"
                value={monto ? monto.toLocaleString("es-CL") : ""} aria-label="Monto"
                onChange={(e) => setMonto(Number(e.target.value.replace(/\D/g, "").slice(0, 9)) || 0)} />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {RAPIDOS.map((r) => (
              <button key={r} type="button" onClick={() => setMonto((m) => m + r)}
                className="rounded-full border px-2.5 py-1 text-xs font-semibold text-neutral-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-marca">
                +{pesos(r)}
              </button>
            ))}
            {tipo === "DEVOLUCION" && t && t.disponible > 0 && (
              <button type="button" onClick={() => setMonto(Math.round(t.disponible))}
                className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-marca">Todo el saldo</button>
            )}
            {monto > 0 && <button type="button" onClick={() => setMonto(0)} className="px-1.5 text-xs text-neutral-400 hover:text-neutral-700">Limpiar</button>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Input value={glosa} maxLength={120} onChange={(e) => setGlosa(e.target.value)} placeholder="Glosa (motivo del movimiento)" aria-label="Glosa" />
          <div className="flex flex-wrap gap-1.5">
            {GLOSAS[tipo].map((g) => (
              <button key={g} type="button" onClick={() => setGlosa(g)} className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600 hover:bg-neutral-200">{g}</button>
            ))}
          </div>
        </div>

        {/* Cuenta de destino del reembolso (solo admin) */}
        {tipo === "REEMBOLSO" && (
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 text-sm">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-700"><Landmark className="h-3.5 w-3.5" /> Transferir a</p>
            {!t?.tieneBanco ? (
              <p className="text-amber-800">El trabajador aún no registra su cuenta bancaria en el portal.</p>
            ) : banco === "cargando" ? (
              <Skeleton className="h-10 w-full" />
            ) : banco === null ? (
              <p className="text-amber-800">No se pudieron leer los datos bancarios. Actualiza la página.</p>
            ) : (
              <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
                <p><span className="text-neutral-500">Banco:</span> <strong>{banco.banco}</strong></p>
                <p><span className="text-neutral-500">Tipo:</span> {ETIQUETA_CUENTA[banco.tipoCuenta]}</p>
                <p><span className="text-neutral-500">N.º:</span> <span className="font-mono font-semibold">{banco.numeroCuenta}</span></p>
                <p><span className="text-neutral-500">Titular:</span> {banco.titular} · <span className="font-mono">{formatearRut(banco.rutTitular)}</span></p>
                <p className="sm:col-span-2"><span className="text-neutral-500">Aviso a:</span> {banco.correoAviso}</p>
              </div>
            )}
          </div>
        )}

        {/* Vista previa */}
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-neutral-50 p-3">
          <div>
            <p className="text-[11px] font-medium text-neutral-500">Saldo del trabajador</p>
            <p className="text-sm tabular-nums text-neutral-400 line-through decoration-neutral-300">{pesos(antes)}</p>
            <p className={cn("font-display text-lg font-extrabold tabular-nums", saldoDespues < 0 ? "text-marca" : delta > 0 ? "text-green-700" : "text-neutral-900")}>{pesos(despues)}</p>
          </div>
          {fuente && (
            <div>
              <p className="text-[11px] font-medium text-neutral-500">{fuente.etiqueta}</p>
              <p className="text-sm tabular-nums text-neutral-400 line-through decoration-neutral-300">{pesos(fuente.antes)}</p>
              <p className={cn("font-display text-lg font-extrabold tabular-nums", fuente.despues < 0 ? "text-marca" : "text-neutral-900")}>{pesos(fuente.despues)}</p>
            </div>
          )}
        </div>

        {(error || (problema && monto > 0)) && (
          <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error ?? problema}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCerrar}>Cancelar</Button>
          <Button className="fondo-marca gap-1.5 text-white shadow-md shadow-red-200" disabled={!!problema || enviando} onClick={guardar}>
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Registrar {ETIQUETA_MOVIMIENTO[tipo].toLowerCase()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
