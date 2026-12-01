// /portal/nueva — asistente para ingresar una rendicion.
// Pide todo lo necesario, valida en vivo con las mismas reglas que el
// servidor (src/lib/rendicion.ts) y explica cada problema con su seccion de
// la politica. Los datos del trabajador (nombre, RUT, area) ya vienen de su
// cuenta. La imputacion contable (cuenta y centro de costo) la hace el
// servidor: aqui el trabajador solo elige el tipo de gasto, entre los que su
// area tiene habilitados. El borrador se guarda en este navegador hasta enviarlo.
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, BookOpen, Bus, Car, Check, CheckCircle2, Copy, FileCheck2, HandCoins, Info, Landmark, Loader2, Package, Plus,
  PiggyBank, Receipt, Send, ShieldCheck, Trash2, TriangleAlert, Utensils, XCircle,
} from "lucide-react";
import PortalLayout from "@/layouts/PortalLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  desglosarIva, HabilitacionGastos, LineaEntrada, MAX_LINEAS, Problema, RendicionEntrada, TIPOS_GASTO, tipoPorId,
  totalRendicion, validarRendicion,
} from "@/lib/rendicion";
import { enlacePolitica, URL_POLITICA_PORTAL } from "@/lib/reglas";
import { entregado, ETIQUETA_CUENTA } from "@/lib/fondosTipos";
import FormularioBanco from "@/components/portal/FormularioBanco";
import type { BancoPortal } from "@/components/portal/modelo";
import { enmascararRut } from "@/lib/rut";
import { fecha, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";

const ICONOS: Record<string, typeof Bus> = { movilizacion: Bus, alimentacion: Utensils, traslados: Car, materiales: Package };
const PASOS = ["Datos", "Gastos", "Revisión", "Enviar"] as const;
const hoy = () => new Date().toLocaleDateString("en-CA");

interface Trabajador { nombre: string; rut: string; cargo: string; area: string }

const lineaNueva = (): LineaEntrada => ({
  fecha: hoy(), tipoGasto: "", descripcion: "", nroComprobante: "", conIva: false, total: 0,
});

export default function NuevaRendicion() {
  const router = useRouter();
  const { data: session } = useSession();
  const claveBorrador = `portal.borrador.${session?.user?.email ?? "anon"}`;

  const [trabajador, setTrabajador] = useState<Trabajador | null>(null);
  const [habilitacion, setHabilitacion] = useState<HabilitacionGastos | null>(null);
  const [saldo, setSaldo] = useState<{ disponible: number; entregado: number; area: string } | null>(null);
  const [banco, setBanco] = useState<BancoPortal | null>(null);
  const [pagoPropioMarcado, setPagoPropioMarcado] = useState(false);
  const [paso, setPaso] = useState(0);
  const [r, setR] = useState<RendicionEntrada>({ fechaDocumento: hoy(), descripcion: "", anticipo: "", lineas: [] });
  const [declaracion, setDeclaracion] = useState(false);
  const [tocado, setTocado] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const restaurado = useRef(false);
  const enviado = useRef(false);

  // Datos del trabajador y tipos de gasto habilitados para su area
  useEffect(() => {
    Promise.all([fetch("/api/portal/datos").then((x) => x.json()), fetch("/api/portal/catalogo").then((x) => x.json())])
      .then(([d, c]) => {
        setTrabajador(d.trabajador ?? null);
        if (d.fondo) setSaldo({ disponible: d.fondo.disponible, entregado: entregado(d.fondo), area: d.fondo.area });
        setBanco(d.banco ?? null);
        setHabilitacion(c.habilitacion ?? null);
      })
      .catch(() => toast.error("No se pudieron cargar tus datos. Recarga la página."));
  }, []);

  // Borrador: se restaura una vez y se guarda en cada cambio
  useEffect(() => {
    if (!session?.user?.email || restaurado.current) return;
    restaurado.current = true;
    try {
      const b = localStorage.getItem(claveBorrador);
      if (b) {
        const g = JSON.parse(b) as { r: RendicionEntrada; paso: number };
        if (g.r?.lineas) {
          // Borradores antiguos traian el centro de costo: ya no se usa
          setR({ ...g.r, lineas: g.r.lineas.map(({ fecha, tipoGasto, descripcion, nroComprobante, conIva, total }) => ({ fecha, tipoGasto, descripcion, nroComprobante, conIva, total })) });
          setPaso(Math.min(g.paso ?? 0, 2));
          toast("Recuperamos tu borrador", { description: "Puedes seguir donde quedaste.", action: { label: "Descartar", onClick: () => descartar() } });
        }
      }
    } catch { /* sin almacenamiento disponible */ }
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!restaurado.current || enviado.current) return;
    try { localStorage.setItem(claveBorrador, JSON.stringify({ r, paso })); } catch { /* sin almacenamiento */ }
  }, [r, paso, claveBorrador]);

  // Primer gasto
  useEffect(() => {
    if (r.lineas.length === 0 && paso === 1) setR((x) => ({ ...x, lineas: [lineaNueva()] }));
  }, [paso, r.lineas.length]);

  // Avisar antes de salir con datos sin enviar
  const conDatos = r.descripcion.trim().length > 0 || r.lineas.some((l) => l.total > 0);
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (conDatos && !enviado.current) e.preventDefault(); };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [conDatos]);

  const descartar = () => {
    try { localStorage.removeItem(claveBorrador); } catch { /* nada */ }
    setR({ fechaDocumento: hoy(), descripcion: "", anticipo: "", lineas: [lineaNueva()] });
    setPaso(0);
    setTocado(new Set());
  };

  const problemas = useMemo(() => validarRendicion(r, habilitacion), [r, habilitacion]);
  const de = (campo: string) => problemas.filter((p) => p.campo === campo);
  const erroresPaso = (n: number) => problemas.filter((p) => p.nivel === "error" && (n === 0 ? !p.campo.startsWith("lineas") : p.campo.startsWith("lineas")));
  const total = totalRendicion(r.lineas);
  const errores = problemas.filter((p) => p.nivel === "error");
  const avisos = problemas.filter((p) => p.nivel === "aviso");
  // Dinero propio: lo que excede su saldo lo puso de su bolsillo (o lo declara el)
  const excedente = saldo ? Math.max(0, total - Math.max(saldo.disponible, 0)) : 0;
  const pagoPropio = excedente > 0 || pagoPropioMarcado;
  const faltaBanco = pagoPropio && !banco;

  const tocar = (...c: string[]) => setTocado((t) => new Set([...t, ...c]));
  const verCampo = (c: string) => tocado.has(c) || tocado.has("*");

  const avanzar = () => {
    const e = paso < 2 ? erroresPaso(paso) : errores;
    if (e.length) {
      tocar("*");
      toast.error(`Hay ${e.length} dato${e.length > 1 ? "s" : ""} por corregir antes de seguir`);
      return;
    }
    setPaso((p) => Math.min(p + 1, 3));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const actualizarLinea = (i: number, cambios: Partial<LineaEntrada>) =>
    setR((x) => ({ ...x, lineas: x.lineas.map((l, k) => (k === i ? { ...l, ...cambios } : l)) }));

  const enviar = async () => {
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const res = await fetch("/api/portal/rendiciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...r, declaracion, pagoPropio }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorEnvio(d.error ?? "No se pudo enviar la rendición.");
        if (d.problemas) tocar("*");
        return;
      }
      enviado.current = true;
      try { localStorage.removeItem(claveBorrador); } catch { /* nada */ }
      toast.success(`Rendición ${d.nro} enviada`, { description: `${pesos(d.total)} · Contabilidad la revisará en la próxima corrida.` });
      router.push(`/portal?nueva=${encodeURIComponent(d.nro)}`);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <PortalLayout
      title="Nueva rendición"
      subtitle="Completa los datos paso a paso. Te avisamos al instante si algo no cumple la política."
      actions={conDatos ? <Button variant="ghost" size="sm" className="text-slate-500" onClick={() => confirm("¿Descartar el borrador?") && descartar()}>Descartar borrador</Button> : undefined}
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5">
          <Pasos actual={paso} onIr={(n) => n < paso && setPaso(n)} />

          {/* ── Paso 1: datos generales ─────────────────────────────── */}
          {paso === 0 && (
            <Tarjeta titulo="Datos de la rendición" icono={Receipt}>
              <div className="rounded-xl border border-dashed bg-slate-50 p-3 text-sm">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Info className="h-3.5 w-3.5" /> Tus datos se completan solos</p>
                {trabajador ? (
                  <p className="text-slate-700"><strong>{trabajador.nombre}</strong> · RUT <span className="font-mono">{enmascararRut(trabajador.rut)}</span> · {trabajador.cargo} · {trabajador.area}</p>
                ) : <Skeleton className="h-5 w-3/4" />}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo etiqueta="Fecha de la rendición" problemas={verCampo("fechaDocumento") ? de("fechaDocumento") : []}>
                  <Input type="date" max={hoy()} value={r.fechaDocumento} onBlur={() => tocar("fechaDocumento")}
                    onChange={(e) => setR({ ...r, fechaDocumento: e.target.value })} />
                </Campo>
                <Campo etiqueta="Anticipo que descuenta (opcional)" ayuda="Si recibiste un fondo por rendir, su número (SOL-0000)." problemas={verCampo("anticipo") ? de("anticipo") : []}>
                  <Input value={r.anticipo ?? ""} placeholder="SOL-5001" onBlur={() => tocar("anticipo")}
                    onChange={(e) => setR({ ...r, anticipo: e.target.value.toUpperCase() })} />
                </Campo>
              </div>
              <Campo etiqueta="Motivo de la rendición" ayuda="Para qué fueron los gastos (por ejemplo: «Visita a cliente en Rancagua»)." problemas={verCampo("descripcion") ? de("descripcion") : []}>
                <textarea value={r.descripcion} maxLength={200} rows={3} onBlur={() => tocar("descripcion")}
                  onChange={(e) => setR({ ...r, descripcion: e.target.value })}
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
                <p className="text-right text-[11px] text-slate-400">{r.descripcion.length}/200</p>
              </Campo>
            </Tarjeta>
          )}

          {/* ── Paso 2: gastos ───────────────────────────────────────── */}
          {paso === 1 && (
            <div className="space-y-4">
              {r.lineas.map((l, i) => (
                <Gasto key={i} n={i} l={l} habilitacion={habilitacion} problemas={problemas.filter((p) => p.campo.startsWith(`lineas.${i}.`))}
                  ver={(c) => verCampo(`lineas.${i}.${c}`)} tocar={(c) => tocar(`lineas.${i}.${c}`)}
                  onCambiar={(c) => actualizarLinea(i, c)}
                  onDuplicar={r.lineas.length < MAX_LINEAS ? () => setR((x) => ({ ...x, lineas: [...x.lineas.slice(0, i + 1), { ...l, nroComprobante: "" }, ...x.lineas.slice(i + 1)] })) : undefined}
                  onQuitar={r.lineas.length > 1 ? () => setR((x) => ({ ...x, lineas: x.lineas.filter((_, k) => k !== i) })) : undefined} />
              ))}
              {r.lineas.length < MAX_LINEAS && (
                <button onClick={() => setR((x) => ({ ...x, lineas: [...x.lineas, lineaNueva()] }))}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white py-4 text-sm font-semibold text-slate-500 transition-colors hover:border-red-300 hover:text-red-600">
                  <Plus className="h-4 w-4" /> Agregar otro gasto
                </button>
              )}
            </div>
          )}

          {/* ── Paso 3: revision ─────────────────────────────────────── */}
          {paso === 2 && (
            <Tarjeta titulo="Revisa antes de enviar" icono={FileCheck2}>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-slate-500">Fecha</dt><dd className="font-medium">{fecha(`${r.fechaDocumento}T12:00:00`)}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Motivo</dt><dd className="font-medium">{r.descripcion}</dd></div>
                {r.anticipo && <div><dt className="text-xs text-slate-500">Anticipo</dt><dd className="font-mono">{r.anticipo}</dd></div>}
              </dl>
              <div className="overflow-hidden rounded-xl border">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-2 text-left">Gasto</th><th className="px-3 py-2 text-right">Neto</th><th className="px-3 py-2 text-right">IVA</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
                  <tbody className="divide-y">
                    {r.lineas.map((l, i) => {
                      const { neto, iva } = desglosarIva(l.total, l.conIva);
                      return (
                        <tr key={i}>
                          <td className="px-3 py-2"><p className="font-medium">{l.descripcion || "—"}</p><p className="text-xs text-slate-500">{tipoPorId(l.tipoGasto)?.nombre} · {fecha(`${l.fecha}T12:00:00`)} · Doc. {l.nroComprobante}</p></td>
                          <td className="px-3 py-2 text-right tabular-nums">{pesos(neto)}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-500">{iva ? pesos(iva) : "—"}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{pesos(l.total)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t bg-slate-50 font-bold"><tr><td colSpan={3} className="px-3 py-2 text-right">Total a rendir</td><td className="px-3 py-2 text-right tabular-nums">{pesos(total)}</td></tr></tfoot>
                </table>
              </div>
              <ListaProblemas problemas={problemas} />
            </Tarjeta>
          )}

          {/* ── Paso 4: declaracion y envio ─────────────────────────── */}
          {paso === 3 && (
            <Tarjeta titulo="Declaración y envío" icono={ShieldCheck}>
              <div className="rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-xs text-slate-500">Vas a rendir</p>
                <p className="text-3xl font-bold tabular-nums text-slate-900">{pesos(total)}</p>
                <p className="text-sm text-slate-500">{r.lineas.length} gasto{r.lineas.length > 1 ? "s" : ""} · {r.descripcion}</p>
              </div>
              <label className={cn("flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors", declaracion ? "border-green-300 bg-green-50" : "hover:bg-slate-50")}>
                <Checkbox checked={declaracion} onCheckedChange={(c) => setDeclaracion(c === true)} className="mt-0.5" />
                <span className="text-sm text-slate-700">
                  Declaro que estos gastos son reales, se hicieron por motivos de trabajo, tengo sus comprobantes y los entregaré si Contabilidad los solicita
                  (<Link href={enlacePolitica("respaldos", URL_POLITICA_PORTAL)} target="_blank" className="font-medium text-red-700 underline">política, sección 5</Link>).
                </span>
              </label>
              {/* Dinero propio: cuenta para el reembolso */}
              <div className={cn("space-y-3 rounded-xl border p-4", pagoPropio ? "border-sky-200 bg-sky-50/60" : "")}>
                {excedente > 0 ? (
                  <p className="flex items-start gap-2 text-sm text-sky-900">
                    <HandCoins className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>Esta rendición supera tu saldo por <strong>{pesos(excedente)}</strong>: esa parte la pagaste de tu bolsillo. Si se aprueba, Tesorería te la reembolsa.</span>
                  </p>
                ) : (
                  <label className="flex cursor-pointer items-start gap-3 text-sm text-neutral-700">
                    <Checkbox checked={pagoPropioMarcado} onCheckedChange={(c) => setPagoPropioMarcado(c === true)} className="mt-0.5" />
                    <span>Pagué alguno de estos gastos con mi propio dinero y necesito que me lo reembolsen.</span>
                  </label>
                )}
                {pagoPropio && (banco ? (
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-sky-900">
                    <Landmark className="h-4 w-4" /> Te reembolsaremos en <strong>{banco.banco}</strong> · {ETIQUETA_CUENTA[banco.tipoCuenta]} <span className="font-mono">{banco.numeroCuenta}</span>
                    <Link href="/portal/cuenta" target="_blank" className="text-xs font-semibold underline">Cambiar</Link>
                  </p>
                ) : trabajador && (
                  <div className="rounded-xl bg-white p-3 ring-1 ring-sky-200">
                    <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-sky-900"><Landmark className="h-4 w-4" /> ¿A qué cuenta te devolvemos el dinero?</p>
                    <FormularioBanco nombre={trabajador.nombre} inicial={{ correoAviso: session?.user?.email ?? "" }} onGuardado={setBanco} />
                  </div>
                ))}
              </div>
              <div className="flex gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <p>Después de enviarla verás la rendición <strong>«En revisión»</strong>. En la próxima corrida del proceso automático se revisa y pasa a aprobada, con observaciones o rechazada. Hasta entonces puedes anularla.</p>
              </div>
              {errorEnvio && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{errorEnvio}</p>}
              {faltaBanco && <p className="text-center text-xs font-medium text-sky-800">Registra tu cuenta bancaria para poder enviar la rendición.</p>}
              <Button className="con-brillo fondo-marca h-12 w-full gap-2 text-base font-semibold text-white shadow-md shadow-red-200 hover:shadow-lg"
                disabled={!declaracion || enviando || errores.length > 0 || faltaBanco} onClick={enviar}>
                {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} Enviar rendición por {pesos(total)}
              </Button>
            </Tarjeta>
          )}

          {/* Navegacion */}
          <div className="flex items-center justify-between">
            {paso > 0 ? (
              <Button variant="outline" className="gap-1.5" onClick={() => setPaso((p) => p - 1)}><ArrowLeft className="h-4 w-4" /> Atrás</Button>
            ) : (
              <Button variant="ghost" asChild><Link href="/portal">Cancelar</Link></Button>
            )}
            {paso < 3 && (
              <Button className="fondo-marca gap-1.5 text-white shadow-md shadow-red-200 hover:shadow-lg" onClick={avanzar}>
                {paso === 2 ? "Continuar al envío" : "Siguiente"} <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Resumen lateral */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="space-y-4 tarjeta p-4">
            <div>
              <p className="text-xs text-slate-500">Total de la rendición</p>
              <p className="text-2xl font-bold tabular-nums text-slate-900">{pesos(total)}</p>
              <p className="text-xs text-slate-400">{r.lineas.length} gasto{r.lineas.length === 1 ? "" : "s"}</p>
            </div>
            <ul className="space-y-1.5 text-sm">
              {TIPOS_GASTO.map((t) => {
                const s = r.lineas.filter((l) => l.tipoGasto === t.id).reduce((a, l) => a + (l.total || 0), 0);
                if (!s) return null;
                const Icon = ICONOS[t.id];
                return (
                  <li key={t.id} className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-slate-400" /><span className="flex-1 text-slate-600">{t.nombre}</span><span className="tabular-nums">{pesos(s)}</span>
                  </li>
                );
              })}
            </ul>
            <div className={cn("flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium",
              errores.length ? "bg-red-50 text-red-700" : avisos.length ? "bg-amber-50 text-amber-800" : "bg-green-50 text-green-700")}>
              {errores.length ? <XCircle className="h-4 w-4" /> : avisos.length ? <TriangleAlert className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              {errores.length ? `${errores.length} dato${errores.length > 1 ? "s" : ""} por corregir` : avisos.length ? `${avisos.length} aviso${avisos.length > 1 ? "s" : ""}` : "Todo en orden"}
            </div>
            {saldo && <SaldoDespues saldo={saldo} total={total} />}
            <Link href={URL_POLITICA_PORTAL} target="_blank" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-700">
              <BookOpen className="h-3.5 w-3.5" /> Ver la política de rendición
            </Link>
          </div>
        </aside>
      </div>
    </PortalLayout>
  );
}

/** Saldo del fondo antes y despues de esta rendicion (aviso si no alcanza). */
function SaldoDespues({ saldo, total }: { saldo: { disponible: number; entregado: number; area: string }; total: number }) {
  const despues = saldo.disponible - total;
  const base = Math.max(saldo.entregado, 1);
  const pctAntes = Math.max(0, Math.min((saldo.disponible / base) * 100, 100));
  const pctDespues = Math.max(0, Math.min((despues / base) * 100, 100));
  const noAlcanza = total > 0 && despues < 0;
  return (
    <div className={cn("space-y-2 rounded-xl border p-3 transition-colors", noAlcanza ? "border-amber-300 bg-amber-50" : "border-red-100 bg-red-50/40")}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600"><PiggyBank className="h-4 w-4 text-marca" /> Tu fondo ({saldo.area})</p>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-white ring-1 ring-black/5">
        <span className="absolute inset-y-0 left-0 rounded-full bg-red-200 transition-all duration-500" style={{ width: `${pctAntes}%` }} />
        <span className="absolute inset-y-0 left-0 rounded-full bg-marca transition-all duration-500" style={{ width: `${pctDespues}%` }} />
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-neutral-500">Disponible <strong className="tabular-nums text-neutral-800">{pesos(saldo.disponible)}</strong></span>
        <span className="text-neutral-500">Queda <strong className={cn("tabular-nums", noAlcanza ? "text-amber-700" : "text-marca")}>{pesos(despues)}</strong></span>
      </div>
      {noAlcanza && (
        <p className="flex items-start gap-1.5 text-[11px] font-medium text-amber-800">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" /> Supera tu saldo por {pesos(-despues)}. Puedes enviarla igual: si se aprueba, Tesorería te reembolsa la diferencia en tu cuenta bancaria.
        </p>
      )}
    </div>
  );
}

function Pasos({ actual, onIr }: { actual: number; onIr: (n: number) => void }) {
  return (
    <ol className="flex items-center gap-2 tarjeta p-3" aria-label="Pasos">
      {PASOS.map((p, i) => (
        <li key={p} className="flex flex-1 items-center gap-2">
          <button onClick={() => onIr(i)} disabled={i >= actual} aria-current={i === actual ? "step" : undefined}
            className={cn("flex items-center gap-2 rounded-lg px-1 text-sm font-semibold disabled:cursor-default",
              i === actual ? "text-slate-900" : i < actual ? "text-green-700 hover:underline" : "text-slate-400")}>
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs",
              i < actual ? "bg-green-500 text-white" : i === actual ? "bg-red-600 text-white ring-4 ring-red-100" : "bg-slate-100 text-slate-400")}>
              {i < actual ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className="hidden sm:inline">{p}</span>
          </button>
          {i < PASOS.length - 1 && <span className={cn("h-0.5 flex-1 rounded-full", i < actual ? "bg-green-300" : "bg-slate-200")} />}
        </li>
      ))}
    </ol>
  );
}

function Tarjeta({ titulo, icono: Icono, children }: { titulo: string; icono: typeof Receipt; children: React.ReactNode }) {
  return (
    <section className="space-y-4 tarjeta p-5 animate-in fade-in slide-in-from-bottom-1">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900"><Icono className="h-5 w-5 text-red-600" /> {titulo}</h2>
      {children}
    </section>
  );
}

function Campo({ etiqueta, ayuda, problemas, children }: { etiqueta: string; ayuda?: string; problemas: Problema[]; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">{etiqueta}</Label>
      {children}
      {ayuda && problemas.length === 0 && <p className="text-xs text-slate-400">{ayuda}</p>}
      {problemas.map((p, i) => <MensajeProblema key={i} p={p} />)}
    </div>
  );
}

function MensajeProblema({ p }: { p: Problema }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-xs", p.nivel === "error" ? "text-red-600" : "text-amber-700")}>
      {p.nivel === "error" ? <XCircle className="mt-px h-3.5 w-3.5 shrink-0" /> : <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />}
      <span>
        {p.mensaje}
        {p.seccion && <> <Link href={enlacePolitica(p.seccion, URL_POLITICA_PORTAL)} target="_blank" className="underline underline-offset-2">¿Por qué?</Link></>}
      </span>
    </p>
  );
}

function ListaProblemas({ problemas }: { problemas: Problema[] }) {
  if (problemas.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm font-medium text-green-800">
        <CheckCircle2 className="h-5 w-5" /> Todo cumple la política. Puedes continuar al envío.
      </div>
    );
  }
  return (
    <div className="space-y-1.5 rounded-xl border p-3">
      <p className="text-sm font-semibold text-slate-800">Antes de enviar:</p>
      {problemas.map((p, i) => {
        const m = p.campo.match(/^lineas\.(\d+)/);
        return <MensajeProblema key={i} p={{ ...p, mensaje: `${m ? `Gasto ${Number(m[1]) + 1}: ` : ""}${p.mensaje}` }} />;
      })}
    </div>
  );
}

function Gasto({ n, l, habilitacion, problemas, ver, tocar, onCambiar, onDuplicar, onQuitar }: {
  n: number; l: LineaEntrada; habilitacion: HabilitacionGastos | null; problemas: Problema[];
  ver: (c: string) => boolean; tocar: (c: string) => void; onCambiar: (c: Partial<LineaEntrada>) => void;
  onDuplicar?: () => void; onQuitar?: () => void;
}) {
  const tipo = tipoPorId(l.tipoGasto);
  const de = (c: string) => (ver(c) ? problemas.filter((p) => p.campo.endsWith(`.${c}`)) : []);
  const { neto, iva } = desglosarIva(l.total || 0, l.conIva);
  const habilitado = (id: string) => !habilitacion || habilitacion.tipos[id] !== false;
  const admiteIva = !habilitacion || habilitacion.admiteIva;
  const conError = problemas.some((p) => p.nivel === "error") && problemas.some((p) => ver(p.campo.split(".").pop()!));

  return (
    <section className={cn("space-y-4 tarjeta p-5 animate-in fade-in slide-in-from-bottom-1", conError && "border-red-200")}>
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-marca text-xs text-white">{n + 1}</span>
          Gasto {n + 1}{tipo && <span className="font-normal text-slate-500">· {tipo.nombre}</span>}
        </h3>
        <div className="flex gap-1">
          {onDuplicar && <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400" onClick={onDuplicar} title="Duplicar gasto" aria-label={`Duplicar gasto ${n + 1}`}><Copy className="h-4 w-4" /></Button>}
          {onQuitar && <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600" onClick={onQuitar} title="Quitar gasto" aria-label={`Quitar gasto ${n + 1}`}><Trash2 className="h-4 w-4" /></Button>}
        </div>
      </div>

      <div>
        <Label className="text-sm">Tipo de gasto</Label>
        <div className="mt-1.5 grid grid-cols-2 gap-2 md:grid-cols-4" role="radiogroup" aria-label={`Tipo del gasto ${n + 1}`}>
          {TIPOS_GASTO.map((t) => {
            const Icon = ICONOS[t.id];
            const sel = l.tipoGasto === t.id;
            const ok = habilitado(t.id);
            return (
              <button key={t.id} type="button" role="radio" aria-checked={sel} disabled={!ok && !sel}
                title={ok ? undefined : "No habilitado para tu área"}
                onClick={() => { onCambiar({ tipoGasto: t.id, conIva: t.iva && admiteIva }); tocar("tipoGasto"); }}
                className={cn("flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-45",
                  sel ? (ok ? "border-red-500 bg-red-50 ring-2 ring-red-100" : "border-red-300 bg-red-50") : "hover:border-slate-300 hover:bg-slate-50")}>
                <Icon className={cn("h-5 w-5", sel ? "text-red-600" : "text-slate-400")} />
                <span className="text-sm font-semibold text-slate-800">{t.nombre}</span>
                <span className="line-clamp-2 text-[11px] leading-snug text-slate-500">{ok ? t.ejemplos : "No habilitado para tu área"}</span>
              </button>
            );
          })}
        </div>
        {de("tipoGasto").map((p, i) => <MensajeProblema key={i} p={p} />)}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Campo etiqueta="Fecha del comprobante" problemas={de("fecha")}>
          <Input type="date" max={hoy()} value={l.fecha} onBlur={() => tocar("fecha")} onChange={(e) => onCambiar({ fecha: e.target.value })} />
        </Campo>
        <Campo etiqueta="Monto total pagado" problemas={de("total")}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">$</span>
            <Input inputMode="numeric" className="pl-6 text-right font-semibold tabular-nums" placeholder="0"
              value={l.total ? l.total.toLocaleString("es-CL") : ""} onBlur={() => tocar("total")}
              onChange={(e) => onCambiar({ total: Number(e.target.value.replace(/\D/g, "").slice(0, 9)) || 0 })} />
          </div>
        </Campo>
        <Campo etiqueta="N.º de boleta o factura" problemas={de("nroComprobante")}>
          <Input value={l.nroComprobante} placeholder="Ej: 123456 o S/N" onBlur={() => tocar("nroComprobante")}
            onChange={(e) => onCambiar({ nroComprobante: e.target.value.toUpperCase().slice(0, 30) })} />
        </Campo>
      </div>

      <Campo etiqueta="Descripción del gasto" problemas={de("descripcion")}>
        <Input value={l.descripcion} maxLength={120} placeholder={tipo ? `Ej: ${tipo.ejemplos.split(",")[0]}` : "¿En qué se gastó?"}
          onBlur={() => tocar("descripcion")} onChange={(e) => onCambiar({ descripcion: e.target.value })} />
      </Campo>

      <div>
        <div className="space-y-1.5">
          <Label className="text-sm">¿Incluye IVA recuperable?</Label>
          <div className="flex items-center gap-3">
            <button type="button" role="switch" aria-checked={l.conIva} onClick={() => onCambiar({ conIva: !l.conIva })}
              className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", l.conIva ? "bg-red-600" : "bg-slate-300")}>
              <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", l.conIva ? "left-[22px]" : "left-0.5")} />
            </button>
            <span className="text-xs text-slate-500">
              {l.conIva ? <>Neto <strong className="tabular-nums text-slate-700">{pesos(neto)}</strong> + IVA <strong className="tabular-nums text-slate-700">{pesos(iva)}</strong></> : "Boleta exenta o sin IVA desglosado"}
            </span>
          </div>
          {de("conIva").map((p, i) => <MensajeProblema key={i} p={p} />)}
        </div>
      </div>
    </section>
  );
}
