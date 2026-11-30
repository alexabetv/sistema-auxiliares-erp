// /admin/fondos — fondos por rendir de cada area.
// Cada area tiene un presupuesto y lo reparte entre sus trabajadores. Lo que
// el ETL aprueba descuenta del saldo del trabajador; lo rechazado no.
// Admin: cambia presupuestos y registra asignaciones, devoluciones y ajustes.
// Viewer: solo consulta.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  ArrowDownLeft, ArrowUpRight, Building2, Check, Clock, HandCoins, Loader2, Pencil, PiggyBank, RefreshCw,
  Scale, Search, TriangleAlert, Undo2, Users, Wallet, X,
} from "lucide-react";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorCarga, Insignia, SinDatos } from "@/components/panel/Estados";
import { useConteo } from "@/hooks/useConteo";
import { ETIQUETA_MOVIMIENTO, SaldoFondo, TipoMovimiento, usoFondo } from "@/lib/fondosTipos";
import { pesos } from "@/lib/formato";
import { enmascararRut } from "@/lib/rut";
import { cn } from "@/lib/utils";

interface TrabajadorFondo extends SaldoFondo {
  rut: string; nombre: string; cargo: string; centroCosto: string;
  cuenta: "ACTIVA" | "DESACTIVADA" | "SIN_CUENTA";
}
interface AreaFondo extends SaldoFondo {
  nombre: string; centroCosto: string; presupuesto: number; sinAsignar: number; actualizadoEn: string;
  trabajadores: TrabajadorFondo[];
}
interface Movimiento {
  id: string; rut: string; nombre: string; area: string; tipo: TipoMovimiento; monto: number;
  glosa: string; creadoPor: string; creadoEn: string;
}
interface Datos { areas: AreaFondo[]; movimientos: Movimiento[] }

// Colores de los segmentos de presupuesto
const SEG = {
  consumido: { color: "var(--marca)", etiqueta: "Rendido aprobado" },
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
  const [mover, setMover] = useState<{ t: TrabajadorFondo; area: AreaFondo } | null>(null);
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
    const t = { presupuesto: 0, asignado: 0, consumido: 0, comprometido: 0, disponible: 0, sinAsignar: 0, trabajadores: 0 };
    for (const a of datos?.areas ?? []) {
      t.presupuesto += a.presupuesto; t.asignado += a.asignado; t.consumido += a.consumido;
      t.comprometido += a.comprometido; t.disponible += Math.max(a.disponible, 0); t.sinAsignar += Math.max(a.sinAsignar, 0);
      t.trabajadores += a.trabajadores.length;
    }
    return t;
  }, [datos]);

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
          {/* Resumen general */}
          <section className="fondo-marca relative overflow-hidden rounded-3xl p-5 text-white shadow-xl shadow-red-900/15 sm:p-6">
            <div className="trama-lineas pointer-events-none absolute inset-0 opacity-60" />
            <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 animate-flotar rounded-full bg-white/10 blur-2xl" />
            <div className="relative grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Kpi etiqueta="Presupuesto total" valor={totales.presupuesto} Icon={Building2} detalle={`${datos?.areas.length ?? "–"} áreas`} cargando={!datos} />
              <Kpi etiqueta="Asignado a trabajadores" valor={totales.asignado} Icon={HandCoins} detalle={`${totales.trabajadores} trabajadores`} cargando={!datos} />
              <Kpi etiqueta="Rendido aprobado" valor={totales.consumido} Icon={ArrowUpRight} detalle={`${pesos(totales.comprometido)} en revisión`} cargando={!datos} />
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
                      onMover={() => area && setMover({ t, area })} />
                  ))}
                </ul>
              )}
            </section>

            {/* Movimientos recientes */}
            <section className="tarjeta overflow-hidden xl:self-start">
              <div className="border-b p-4">
                <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-neutral-900"><Clock className="h-5 w-5 text-marca" /> Últimos movimientos</h2>
                <p className="text-xs text-neutral-500">Asignaciones, devoluciones y ajustes registrados.</p>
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
  const [guardando, setGuardando] = useState(false);
  const uso = a.presupuesto > 0 ? Math.round(((a.consumido + a.comprometido) / a.presupuesto) * 100) : 0;
  const usoAnimado = useConteo(uso, 1000);

  const guardar = async () => {
    setGuardando(true);
    try {
      const res = await fetch("/api/fondos/areas", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: a.nombre, presupuesto: Number(valor.replace(/\D/g, "")) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.error ?? "No se pudo guardar"); return; }
      toast.success(`Presupuesto de ${a.nombre} actualizado`, { description: pesos(d.presupuesto) });
      setEditando(false);
      onGuardado();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div role="button" tabIndex={0} onClick={onElegir} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && onElegir()}
      aria-pressed={activa} style={{ animationDelay: `${retraso}ms` }}
      className={cn("tarjeta group relative animate-subir cursor-pointer overflow-hidden p-4 text-left transition-all hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300",
        activa && "ring-2 ring-marca")}>
      <span className={cn("absolute inset-x-0 top-0 h-1 transition-colors", activa ? "bg-marca" : "bg-transparent group-hover:bg-red-200")} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-extrabold text-neutral-900">{a.nombre}</p>
          <p className="text-[11px] text-neutral-400">CeCo {a.centroCosto} · {a.trabajadores.length} trabajadores</p>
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
          <span className="text-neutral-500">Aprobado <strong className="tabular-nums text-neutral-800">{pesos(a.consumido)}</strong></span>
          <span className="text-right text-neutral-500">Sin asignar <strong className="tabular-nums text-neutral-800">{pesos(a.sinAsignar)}</strong></span>
        </div>
      </div>
    </div>
  );
}

function FilaTrabajador({ t, esAdmin, destacado, onMover }: { t: TrabajadorFondo; esAdmin: boolean; destacado: boolean; onMover: () => void }) {
  const uso = usoFondo(t);
  const pctConsumido = t.asignado > 0 ? Math.min((t.consumido / t.asignado) * 100, 100) : 0;
  const pctRevision = t.asignado > 0 ? Math.min((t.comprometido / t.asignado) * 100, 100 - pctConsumido) : 0;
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
        </p>
      </div>
      <div className="order-last w-full sm:order-none sm:w-48">
        <div className="flex h-2 overflow-hidden rounded-full bg-neutral-100" title={`Usado ${Math.round(uso)}%`}>
          <span className="h-full bg-marca transition-[width] duration-700" style={{ width: `${pctConsumido}%` }} />
          <span className="h-full bg-amber-400 transition-[width] duration-700" style={{ width: `${pctRevision}%` }} />
        </div>
        <p className="mt-1 flex justify-between text-[11px] text-neutral-500">
          <span>{pesos(t.consumido)} de {pesos(t.asignado)}</span>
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
        <Button size="sm" variant="outline" className="shrink-0 gap-1.5 border-red-200 text-marca hover:bg-red-50 hover:text-red-700" onClick={onMover}>
          <HandCoins className="h-4 w-4" /> Mover fondos
        </Button>
      )}
    </li>
  );
}

const TIPOS: { id: TipoMovimiento; titulo: string; texto: string; Icon: typeof Wallet }[] = [
  { id: "ASIGNACION", titulo: "Asignar", texto: "Entregar fondos del área", Icon: ArrowDownLeft },
  { id: "DEVOLUCION", titulo: "Devolución", texto: "El trabajador devuelve saldo", Icon: Undo2 },
  { id: "AJUSTE", titulo: "Ajuste", texto: "Corregir (+ o −)", Icon: Scale },
];
const RAPIDOS = [50_000, 100_000, 250_000, 500_000];
const GLOSAS: Record<TipoMovimiento, string[]> = {
  ASIGNACION: ["Fondo por rendir del mes", "Refuerzo por actividad en terreno", "Fondo para evento"],
  DEVOLUCION: ["Devolución de saldo no utilizado", "Cierre de fondo del mes"],
  AJUSTE: ["Corrección de asignación", "Regularización con Tesorería"],
};

function DialogoMovimiento({ datos, onCerrar, onGuardado }: {
  datos: { t: TrabajadorFondo; area: AreaFondo } | null; onCerrar: () => void; onGuardado: (rut: string) => void;
}) {
  const [tipo, setTipo] = useState<TipoMovimiento>("ASIGNACION");
  const [monto, setMonto] = useState(0);
  const [negativo, setNegativo] = useState(false);
  const [glosa, setGlosa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (datos) { setTipo("ASIGNACION"); setMonto(0); setNegativo(false); setGlosa(""); setError(null); }
  }, [datos]);

  const t = datos?.t;
  const a = datos?.area;
  const delta = tipo === "DEVOLUCION" || (tipo === "AJUSTE" && negativo) ? -monto : monto;
  const saldoDespues = (t?.disponible ?? 0) + delta;
  const libreDespues = (a?.sinAsignar ?? 0) - delta;
  const problema = !t || !a ? null
    : monto <= 0 ? "Ingresa un monto."
    : delta > 0 && delta > a.sinAsignar ? `El área solo tiene ${pesos(a.sinAsignar)} sin asignar.`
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
      toast.success(`${ETIQUETA_MOVIMIENTO[tipo]} registrada`, { description: `${t.nombre}: saldo ${pesos(d.saldo?.disponible)}` });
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

        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tipo de movimiento">
          {TIPOS.map(({ id, titulo, texto, Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={tipo === id} onClick={() => { setTipo(id); setError(null); }}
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

        {/* Vista previa */}
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-neutral-50 p-3">
          <div>
            <p className="text-[11px] font-medium text-neutral-500">Saldo del trabajador</p>
            <p className="text-sm tabular-nums text-neutral-400 line-through decoration-neutral-300">{pesos(antes)}</p>
            <p className={cn("font-display text-lg font-extrabold tabular-nums", saldoDespues < 0 ? "text-marca" : delta > 0 ? "text-green-700" : "text-neutral-900")}>{pesos(despues)}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-neutral-500">Sin asignar en {a?.nombre}</p>
            <p className="text-sm tabular-nums text-neutral-400 line-through decoration-neutral-300">{pesos(a?.sinAsignar)}</p>
            <p className={cn("font-display text-lg font-extrabold tabular-nums", libreDespues < 0 ? "text-marca" : "text-neutral-900")}>{pesos(libreDespues)}</p>
          </div>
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
