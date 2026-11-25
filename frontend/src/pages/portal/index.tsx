// /portal — inicio del trabajador: cuanto ha rendido y en que estado esta
// cada rendicion (verde aprobado, rojo rechazado), que debe corregir, y
// acceso a ingresar una rendicion nueva.
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDownWideNarrow, ArrowRight, BadgeCheck, Building2, ChevronRight, Clock, FilePlus2,
  Hourglass, IdCard, RefreshCw, Search, Wallet, XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import PortalLayout from "@/layouts/PortalLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCarga, SinDatos } from "@/components/panel/Estados";
import DetalleRendicion, { InsigniaPortal } from "@/components/portal/DetalleRendicion";
import { COLOR, construirRendiciones, DatosPortal, ETIQUETA, EstadoPortal, Rendicion, rendiciones as cantidadRend } from "@/components/portal/modelo";
import { enmascararRut } from "@/lib/rut";
import { fecha, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";

type Filtro = "TODAS" | EstadoPortal;

// Numero que sube hasta su valor (sin animar si el usuario prefiere menos movimiento)
function useConteo(valor: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(valor); return; }
    let f = 0;
    const t0 = performance.now();
    const paso = (t: number) => {
      const p = Math.min((t - t0) / ms, 1);
      setV(Math.round(valor * (1 - (1 - p) ** 3)));
      if (p < 1) f = requestAnimationFrame(paso);
    };
    f = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(f);
  }, [valor, ms]);
  return v;
}

export default function Portal() {
  const router = useRouter();
  const [datos, setDatos] = useState<DatosPortal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recargando, setRecargando] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("TODAS");
  const [buscar, setBuscar] = useState("");
  const [orden, setOrden] = useState<"fecha" | "monto">("fecha");
  const [abierta, setAbierta] = useState<string | null>(null);

  const cargar = useCallback(async (silencioso = false) => {
    if (silencioso) setRecargando(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/datos", { cache: "no-store" });
      if (res.status === 401) return router.replace("/");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? `El servidor respondió ${res.status}`);
      setDatos(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRecargando(false);
    }
  }, [router]);
  useEffect(() => { cargar(); }, [cargar]);

  // Recien enviada desde el asistente: /portal?nueva=WEB-00001
  useEffect(() => {
    const n = router.query.nueva;
    if (typeof n === "string" && datos) {
      setAbierta(n);
      router.replace("/portal", undefined, { shallow: true });
    }
  }, [router, datos]);

  const rendiciones = useMemo(() => (datos ? construirRendiciones(datos) : []), [datos]);
  const vigentes = rendiciones.filter((r) => r.estado !== "ANULADA");
  const suma = (e: EstadoPortal) => vigentes.filter((r) => r.estado === e).reduce((s, r) => s + r.monto, 0);
  const cuenta = (e: EstadoPortal) => vigentes.filter((r) => r.estado === e).length;
  const total = vigentes.reduce((s, r) => s + r.monto, 0);
  const rechazadas = vigentes.filter((r) => r.estado === "RECHAZADO");
  const conObs = vigentes.filter((r) => r.estado === "PENDIENTE");

  const visibles = rendiciones
    .filter((r) => filtro === "TODAS" ? r.estado !== "ANULADA" : r.estado === filtro)
    .filter((r) => {
      const q = buscar.trim().toLowerCase();
      return !q || r.nro.toLowerCase().includes(q) || r.descripcion.toLowerCase().includes(q);
    })
    .sort((a, b) => (orden === "monto" ? b.monto - a.monto : b.fecha.localeCompare(a.fecha)));

  const porMes = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    for (const r of vigentes) {
      const k = r.fecha.slice(0, 7);
      const fila = m.get(k) ?? { mes: k, etiqueta: new Date(`${k}-15T12:00:00`).toLocaleDateString("es-CL", { month: "short", year: "2-digit" }) };
      fila[r.estado] = ((fila[r.estado] as number) ?? 0) + r.monto;
      m.set(k, fila);
    }
    return [...m.values()].sort((a, b) => String(a.mes).localeCompare(String(b.mes)));
  }, [vigentes]);

  const dona = (["APROBADO", "PENDIENTE", "EN_REVISION", "RECHAZADO"] as EstadoPortal[])
    .map((e) => ({ estado: e, nombre: ETIQUETA[e], valor: suma(e) }))
    .filter((d) => d.valor > 0);

  const anular = async (id: string) => {
    const res = await fetch(`/api/portal/rendiciones/${id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(d.error ?? "No se pudo anular"); return; }
    toast.success("Rendición anulada");
    setAbierta(null);
    cargar(true);
  };

  const elegir = (f: Filtro) => {
    setFiltro((x) => (x === f ? "TODAS" : f));
    requestAnimationFrame(() => document.getElementById("mis-rendiciones")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const t = datos?.trabajador;
  const detalle = rendiciones.find((r) => r.clave === abierta) ?? null;

  return (
    <PortalLayout
      title={t ? `Hola, ${t.nombre.split(" ")[0]}` : "Mis rendiciones"}
      subtitle="Aquí ves cuánto has rendido, en qué estado está cada rendición y qué debes corregir."
      actions={
        <>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => cargar(true)} disabled={recargando || !datos}>
            <RefreshCw className={cn("h-4 w-4", recargando && "animate-spin")} /> Actualizar
          </Button>
          <Button asChild className="gap-2 bg-red-600 text-white shadow-md shadow-red-200 hover:bg-red-700">
            <Link href="/portal/nueva"><FilePlus2 className="h-4 w-4" /> Nueva rendición</Link>
          </Button>
        </>
      }
    >
      {error && !datos ? (
        <div className="rounded-2xl border bg-white shadow-sm"><ErrorCarga mensaje={error} onReintentar={() => cargar()} /></div>
      ) : (
        <div className="space-y-5">
          {/* Ficha del trabajador */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border bg-white px-5 py-3 text-sm shadow-sm">
            {t ? (
              <>
                <span className="flex items-center gap-2 text-slate-600"><IdCard className="h-4 w-4 text-slate-400" /> RUT <span className="font-mono font-medium text-slate-800">{enmascararRut(t.rut)}</span></span>
                <span className="flex items-center gap-2 text-slate-600"><BadgeCheck className="h-4 w-4 text-slate-400" /> {t.cargo}</span>
                <span className="flex items-center gap-2 text-slate-600"><Building2 className="h-4 w-4 text-slate-400" /> {t.area} · CeCo <span className="font-mono">{t.centroCosto}</span></span>
              </>
            ) : <Skeleton className="h-5 w-2/3" />}
          </div>

          {/* Alertas de accion */}
          {datos && rechazadas.length > 0 && (
            <button onClick={() => elegir("RECHAZADO")} className="group flex w-full items-center gap-4 rounded-2xl border border-red-200 bg-gradient-to-r from-red-50 to-white p-4 text-left shadow-sm transition hover:shadow-md">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600"><XCircle className="h-5 w-5" /></span>
              <span className="flex-1">
                <span className="block font-semibold text-red-800">Tienes {cantidadRend(rechazadas.length)} rechazada{rechazadas.length > 1 ? "s" : ""} por {pesos(rechazadas.reduce((s, r) => s + r.monto, 0))}</span>
                <span className="block text-sm text-red-700/80">No llegaron a Contabilidad. Revisa qué corregir en cada una.</span>
              </span>
              <ArrowRight className="h-5 w-5 text-red-400 transition-transform group-hover:translate-x-1" />
            </button>
          )}
          {datos && conObs.length > 0 && (
            <button onClick={() => elegir("PENDIENTE")} className="group flex w-full items-center gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 text-left shadow-sm transition hover:shadow-md">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600"><AlertTriangle className="h-5 w-5" /></span>
              <span className="flex-1">
                <span className="block font-semibold text-amber-900">{cantidadRend(conObs.length)} con observaciones</span>
                <span className="block text-sm text-amber-800/80">Se enviaron a Contabilidad, pero conviene revisarlas.</span>
              </span>
              <ArrowRight className="h-5 w-5 text-amber-400 transition-transform group-hover:translate-x-1" />
            </button>
          )}

          {/* Montos */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Monto etiqueta="Total rendido" monto={total} cantidad={vigentes.length} Icon={Wallet} color="#0f172a" activo={filtro === "TODAS"} onClick={() => setFiltro("TODAS")} cargando={!datos} grande />
            <Monto etiqueta="Aprobado" monto={suma("APROBADO")} cantidad={cuenta("APROBADO")} Icon={BadgeCheck} color={COLOR.APROBADO} activo={filtro === "APROBADO"} onClick={() => elegir("APROBADO")} cargando={!datos} />
            <Monto etiqueta="Rechazado" monto={suma("RECHAZADO")} cantidad={cuenta("RECHAZADO")} Icon={XCircle} color={COLOR.RECHAZADO} activo={filtro === "RECHAZADO"} onClick={() => elegir("RECHAZADO")} cargando={!datos} />
            <Monto etiqueta="Con observaciones" monto={suma("PENDIENTE")} cantidad={cuenta("PENDIENTE")} Icon={AlertTriangle} color={COLOR.PENDIENTE} activo={filtro === "PENDIENTE"} onClick={() => elegir("PENDIENTE")} cargando={!datos} />
            <Monto etiqueta="En revisión" monto={suma("EN_REVISION")} cantidad={cuenta("EN_REVISION")} Icon={Hourglass} color={COLOR.EN_REVISION} activo={filtro === "EN_REVISION"} onClick={() => elegir("EN_REVISION")} cargando={!datos} />
          </div>

          {/* Barra de proporcion por monto */}
          {datos && total > 0 && (
            <div className="rounded-2xl border bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                <span>Distribución de lo rendido</span>
                <span className="font-semibold text-green-700">{Math.round((suma("APROBADO") / total) * 100)}% aprobado</span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                {(["APROBADO", "PENDIENTE", "EN_REVISION", "RECHAZADO"] as EstadoPortal[]).map((e) => suma(e) > 0 && (
                  <button key={e} onClick={() => elegir(e)} title={`${ETIQUETA[e]}: ${pesos(suma(e))}`} className="h-full transition-all hover:opacity-80"
                    style={{ width: `${(suma(e) / total) * 100}%`, background: COLOR[e] }} aria-label={`${ETIQUETA[e]} ${pesos(suma(e))}`} />
                ))}
              </div>
            </div>
          )}

          {/* Graficos */}
          {datos && vigentes.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="rounded-2xl border bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-slate-800">Montos rendidos por mes</h2>
                <p className="mb-2 text-[11px] text-slate-400">Según la fecha del documento.</p>
                <div className="h-[210px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={porMes} margin={{ left: 0, right: 8, top: 4 }}>
                      <CartesianGrid vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <YAxis width={56} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false}
                        tickFormatter={(v: number) => (v >= 1_000_000 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1000)}k`)} />
                      <Tooltip cursor={{ fill: "#f1f5f9" }} formatter={(v, n) => [pesos(Number(v)), ETIQUETA[n as EstadoPortal] ?? n]} />
                      {(["APROBADO", "PENDIENTE", "EN_REVISION", "RECHAZADO"] as EstadoPortal[]).map((e, i, a) => (
                        <Bar key={e} dataKey={e} stackId="m" fill={COLOR[e]} radius={i === a.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={56} animationDuration={600} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-2xl border bg-white p-4 shadow-sm">
                <h2 className="text-sm font-semibold text-slate-800">¿Dónde está mi dinero?</h2>
                <p className="mb-2 text-[11px] text-slate-400">Haz clic en un segmento para ver esas rendiciones.</p>
                <div className="flex h-[210px] items-center">
                  <div className="relative h-full flex-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={dona} dataKey="valor" nameKey="nombre" innerRadius="60%" outerRadius="92%" paddingAngle={2} stroke="#fff" strokeWidth={2}
                          animationDuration={600} className="cursor-pointer outline-none" onClick={(_, i) => elegir(dona[i].estado)}>
                          {dona.map((d) => <Cell key={d.estado} fill={COLOR[d.estado]} opacity={filtro !== "TODAS" && filtro !== d.estado ? 0.3 : 1} />)}
                        </Pie>
                        <Tooltip formatter={(v) => pesos(Number(v))} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-[11px] text-slate-400">Total</span>
                      <span className="text-sm font-bold tabular-nums text-slate-800">{pesos(total)}</span>
                    </div>
                  </div>
                  <ul className="w-40 space-y-1.5 text-xs">
                    {dona.map((d) => (
                      <li key={d.estado} className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR[d.estado] }} />
                        <span className="flex-1 text-slate-600">{d.nombre}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Lista */}
          <section id="mis-rendiciones" className="scroll-mt-20 overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b p-3">
              <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filtrar por estado">
                {(["TODAS", "EN_REVISION", "APROBADO", "PENDIENTE", "RECHAZADO", "ANULADA"] as Filtro[]).map((f) => {
                  const n = f === "TODAS" ? vigentes.length : rendiciones.filter((r) => r.estado === f).length;
                  if (f === "ANULADA" && n === 0) return null;
                  return (
                    <button key={f} role="tab" aria-selected={filtro === f} onClick={() => setFiltro(f)}
                      className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                        filtro === f ? "border-slate-800 bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50")}>
                      {f !== "TODAS" && <span className="h-1.5 w-1.5 rounded-full" style={{ background: COLOR[f as EstadoPortal] }} />}
                      {f === "TODAS" ? "Todas" : ETIQUETA[f as EstadoPortal]}
                      <span className={cn("tabular-nums", filtro === f ? "text-white/70" : "text-slate-400")}>{n}</span>
                    </button>
                  );
                })}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="N.º o descripción…" className="h-8 w-52 pl-8 text-sm" aria-label="Buscar rendición" />
                </div>
                <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setOrden((o) => (o === "fecha" ? "monto" : "fecha"))}>
                  <ArrowDownWideNarrow className="h-4 w-4" /> {orden === "fecha" ? "Más recientes" : "Mayor monto"}
                </Button>
              </div>
            </div>

            {!datos ? (
              <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
            ) : rendiciones.length === 0 ? (
              <SinDatos titulo="Aún no tienes rendiciones">
                <Button asChild size="sm" className="mt-2 gap-1.5 bg-red-600 text-white hover:bg-red-700"><Link href="/portal/nueva"><FilePlus2 className="h-4 w-4" /> Ingresar mi primera rendición</Link></Button>
              </SinDatos>
            ) : visibles.length === 0 ? (
              <SinDatos titulo="Ninguna rendición coincide con el filtro" />
            ) : (
              <ul className="divide-y">
                {visibles.map((r) => <Fila key={r.clave} r={r} onAbrir={() => setAbierta(r.clave)} />)}
              </ul>
            )}
          </section>
        </div>
      )}

      <DetalleRendicion r={detalle} onCerrar={() => setAbierta(null)} onAnular={anular} />
    </PortalLayout>
  );
}

function Monto({ etiqueta, monto, cantidad, Icon, color, activo, onClick, cargando, grande }: {
  etiqueta: string; monto: number; cantidad: number; Icon: typeof Wallet; color: string;
  activo: boolean; onClick: () => void; cargando: boolean; grande?: boolean;
}) {
  const v = useConteo(monto);
  return (
    <button onClick={onClick} disabled={cargando} aria-pressed={activo}
      className={cn("group relative overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md disabled:pointer-events-none",
        grande && "col-span-2 lg:col-span-1", activo && "ring-2")}
      style={activo ? ({ "--tw-ring-color": color } as React.CSSProperties) : undefined}>
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: color }} />
      <div className="flex items-start justify-between">
        <span className="text-xs font-medium text-slate-500">{etiqueta}</span>
        <Icon className="h-4 w-4" style={{ color }} />
      </div>
      {cargando ? <Skeleton className="mt-2 h-7 w-28" /> : (
        <p className="mt-1 text-xl font-bold tabular-nums xl:text-2xl" style={{ color }}>{pesos(v)}</p>
      )}
      <p className="mt-0.5 text-[11px] text-slate-400">{cargando ? "…" : cantidadRend(cantidad)}</p>
    </button>
  );
}

function Fila({ r, onAbrir }: { r: Rendicion; onAbrir: () => void }) {
  const errores = r.hallazgos.filter((h) => h.nivel === "ERROR").length;
  const avisos = r.hallazgos.length - errores;
  const colorMonto = r.estado === "APROBADO" ? "text-green-700" : r.estado === "RECHAZADO" ? "text-red-600" : r.estado === "ANULADA" ? "text-slate-400 line-through" : "text-slate-900";
  return (
    <li>
      <button onClick={onAbrir} className="group flex w-full items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-slate-50">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${COLOR[r.estado]}14`, color: COLOR[r.estado] }}>
          {r.estado === "APROBADO" ? <BadgeCheck className="h-5 w-5" /> : r.estado === "RECHAZADO" ? <XCircle className="h-5 w-5" /> : r.estado === "PENDIENTE" ? <AlertTriangle className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-slate-800">{r.nro}</span>
            <InsigniaPortal estado={r.estado} />
            {r.origen === "PORTAL" && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Portal</span>}
          </span>
          <span className="mt-0.5 block truncate text-sm text-slate-500">{r.descripcion}</span>
          {(errores > 0 || avisos > 0) && (
            <span className={cn("mt-0.5 block text-xs font-medium", errores ? "text-red-600" : "text-amber-700")}>
              {errores > 0 ? `${errores} cosa${errores > 1 ? "s" : ""} por corregir` : `${avisos} observación${avisos > 1 ? "es" : ""}`} →
            </span>
          )}
        </span>
        <span className="text-right">
          <span className={cn("block font-bold tabular-nums", colorMonto)}>{pesos(r.monto)}</span>
          <span className="block text-xs text-slate-400">{fecha(r.fecha)}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
      </button>
    </li>
  );
}
