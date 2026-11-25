/**
 * /admin — Panel de gestion de rendiciones.
 * Lee /api/{facturas,errores,respuestas,control}; los datos los publica el ETL
 * (etl/src/panel_db.py) con el resultado real de la validacion.
 *
 * Interacciones: las tarjetas de indicadores y los graficos filtran la tabla;
 * los filtros se combinan (estado + regla + respuesta del ERP + busqueda);
 * al hacer clic en un documento se abre su detalle (DetalleFactura).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  CheckCircle2, ChevronRight, Download, FilterX, RefreshCw, Search, X, XCircle,
} from "lucide-react";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Indicadores, { FiltroTarjeta } from "@/components/panel/Indicadores";
import { DatoRegla, GraficoEstados, GraficoReglas } from "@/components/panel/Graficos";
import DetalleFactura from "@/components/panel/DetalleFactura";
import LineaTiempoETL from "@/components/panel/LineaTiempoETL";
import { TablaErrores, TablaRespuestas } from "@/components/panel/TablasSecundarias";
import { Cargando, ErrorCarga, SinDatos } from "@/components/panel/Estados";
import { InsigniaErp, InsigniaEstado } from "@/components/panel/Insignias";
import {
  Carga, ControlETL, ErrorETL, ETIQUETA_ESTADO, EstadoFactura, Factura, RespuestaERP,
} from "@/components/panel/tipos";
import { Hallazgo, interpretarMotivo, REGLAS, reglaPorId } from "@/lib/reglas";
import { fecha, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";

type Pestana = "documentos" | "errores" | "respuestas" | "control";
type FiltroErp = "TODOS" | "CON" | "SIN";

async function obtener<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (res.status === 401) throw new Error("La sesión expiró. Vuelve a iniciar sesión.");
  if (!res.ok) throw new Error(`El servidor respondió ${res.status} en ${url}`);
  return res.json();
}

function useCarga<T>(url: string) {
  const [carga, setCarga] = useState<Carga<T>>({ estado: "cargando" });
  const cargar = useCallback(async () => {
    setCarga({ estado: "cargando" });
    try {
      setCarga({ estado: "listo", datos: await obtener<T>(url) });
    } catch (e) {
      setCarga({ estado: "error", mensaje: (e as Error).message });
    }
  }, [url]);
  return [carga, cargar] as const;
}

const datosDe = <T,>(c: Carga<T[]>): T[] => (c.estado === "listo" ? c.datos : []);

export default function PanelRendiciones() {
  const { data: session, status } = useSession();
  const esAdmin = (session?.user as { role?: string } | undefined)?.role === "admin";

  const [facturas, cargarFacturas] = useCarga<Factura[]>("/api/facturas");
  const [errores, cargarErrores] = useCarga<ErrorETL[]>("/api/errores");
  const [respuestas, cargarRespuestas] = useCarga<RespuestaERP[]>("/api/respuestas");
  const [control, cargarControl] = useCarga<ControlETL[]>("/api/control");
  const [actualizado, setActualizado] = useState("");

  const cargarTodo = useCallback(async () => {
    await Promise.all([cargarFacturas(), cargarErrores(), cargarRespuestas(), cargarControl()]);
    setActualizado(new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }));
  }, [cargarFacturas, cargarErrores, cargarRespuestas, cargarControl]);

  useEffect(() => {
    if (status === "authenticated") cargarTodo();
  }, [status, cargarTodo]);

  // ── Filtros ────────────────────────────────────────────────────────────────
  const [pestana, setPestana] = useState<Pestana>("documentos");
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<EstadoFactura | null>(null);
  const [regla, setRegla] = useState<string | null>(null);
  const [erp, setErp] = useState<FiltroErp>("TODOS");
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [detalle, setDetalle] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const tablaRef = useRef<HTMLDivElement>(null);

  const irATabla = () =>
    requestAnimationFrame(() => tablaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));

  // ── Datos derivados ────────────────────────────────────────────────────────
  const listaFacturas = datosDe(facturas);
  const hallazgosPorDoc = useMemo(() => {
    const m = new Map<string, Hallazgo[]>();
    for (const e of datosDe(errores)) {
      const h = interpretarMotivo(e.motivo);
      m.set(e.nroFactura, [...(m.get(e.nroFactura) ?? []), h]);
    }
    return m;
  }, [errores]);

  const erpPorDoc = useMemo(() => {
    const m = new Map<string, RespuestaERP>();
    // vienen ordenadas de la mas reciente a la mas antigua
    for (const r of datosDe(respuestas)) if (!m.has(r.nroFactura)) m.set(r.nroFactura, r);
    return m;
  }, [respuestas]);

  const conteoEstados = useMemo(() => {
    const c: Record<EstadoFactura, number> = { APROBADO: 0, PENDIENTE: 0, RECHAZADO: 0 };
    for (const f of listaFacturas) c[f.estadoFlexfield]++;
    return c;
  }, [listaFacturas]);

  const datosReglas: DatoRegla[] = useMemo(() => {
    const acc = new Map<string, DatoRegla & { docs: Set<string> }>();
    for (const [nro, hs] of hallazgosPorDoc) {
      for (const h of hs) {
        const d = acc.get(h.regla.id) ?? { id: h.regla.id, nombre: h.regla.nombre, errores: 0, advertencias: 0, documentos: 0, docs: new Set() };
        if (h.nivel === "ERROR") d.errores++; else d.advertencias++;
        d.docs.add(nro);
        acc.set(h.regla.id, d);
      }
    }
    return [...acc.values()]
      .map(({ docs, ...d }) => ({ ...d, documentos: docs.size }))
      .sort((a, b) => b.errores + b.advertencias - (a.errores + a.advertencias));
  }, [hallazgosPorDoc]);

  const conErp = listaFacturas.filter((f) => erpPorDoc.has(f.nroFactura)).length;

  const filtradas = useMemo(() => {
    const q = texto.trim().toLowerCase();
    return listaFacturas.filter((f) => {
      if (q && !f.nroFactura.toLowerCase().includes(q) && !f.nombreProveedor.toLowerCase().includes(q)) return false;
      if (estado && f.estadoFlexfield !== estado) return false;
      if (regla && !(hallazgosPorDoc.get(f.nroFactura) ?? []).some((h) => h.regla.id === regla)) return false;
      if (erp === "CON" && !erpPorDoc.has(f.nroFactura)) return false;
      if (erp === "SIN" && erpPorDoc.has(f.nroFactura)) return false;
      return true;
    });
  }, [listaFacturas, texto, estado, regla, erp, hallazgosPorDoc, erpPorDoc]);

  // La seleccion solo conserva documentos visibles
  useEffect(() => {
    setSeleccion((s) => s.filter((n) => filtradas.some((f) => f.nroFactura === n)));
  }, [filtradas]);

  const hayFiltros = Boolean(texto || estado || regla || erp !== "TODOS");
  const limpiarFiltros = () => { setTexto(""); setEstado(null); setRegla(null); setErp("TODOS"); };

  const tarjetaActiva: FiltroTarjeta | null =
    erp === "CON" ? "CON_ERP" : estado ?? (hayFiltros ? null : "TODOS");

  const elegirTarjeta = (t: FiltroTarjeta) => {
    if (t === "TODOS") limpiarFiltros();
    else if (t === "CON_ERP") setErp((e) => (e === "CON" ? "TODOS" : "CON"));
    else setEstado((e) => (e === t ? null : t));
    irATabla();
  };

  // ── Acciones ───────────────────────────────────────────────────────────────
  const cambiarEstado = async (nros: string[], nuevo: EstadoFactura): Promise<boolean> => {
    try {
      const res = await fetch("/api/facturas/actualizar-estado", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nroFacturas: nros, nuevoEstado: nuevo }),
      });
      if (res.status === 403) throw new Error("Tu rol es de consulta: no puede cambiar estados.");
      if (!res.ok) throw new Error(`No se pudo actualizar (error ${res.status}).`);
      toast.success(`${nros.length} documento(s) marcado(s) como ${ETIQUETA_ESTADO[nuevo].toLowerCase()}`);
      await cargarFacturas();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    }
  };

  const procesarSeleccion = async (nuevo: EstadoFactura) => {
    if (!confirm(`¿Marcar ${seleccion.length} documento(s) como ${ETIQUETA_ESTADO[nuevo].toLowerCase()}?`)) return;
    setGuardando(true);
    if (await cambiarEstado(seleccion, nuevo)) setSeleccion([]);
    setGuardando(false);
  };

  const exportarCSV = () => {
    const cols = ["nroFactura", "nombreProveedor", "importeFactura", "fechaFactura", "estadoFlexfield", "descripcionEstado"] as const;
    const filas = filtradas.map((f) => cols.map((c) => `"${String(f[c] ?? "").replace(/"/g, '""')}"`).join(";"));
    const blob = new Blob(["﻿" + [cols.join(";"), ...filas].join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `documentos_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.info(`CSV exportado con ${filtradas.length} documento(s)`);
  };

  const cargandoAlgo = [facturas, errores, respuestas, control].some((c) => c.estado === "cargando");
  const cargandoDocs = facturas.estado === "cargando";

  const pestanas: { id: Pestana; nombre: string; n?: number }[] = [
    { id: "documentos", nombre: "Documentos", n: facturas.estado === "listo" ? facturas.datos.length : undefined },
    { id: "errores", nombre: "Errores", n: errores.estado === "listo" ? errores.datos.length : undefined },
    { id: "respuestas", nombre: "Respuestas del ERP", n: respuestas.estado === "listo" ? respuestas.datos.length : undefined },
    { id: "control", nombre: "Control ETL", n: control.estado === "listo" ? control.datos.length : undefined },
  ];

  if (status === "loading") {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">Cargando sesión…</div>;
  }

  return (
    <AdminLayout
      title="Rendiciones"
      subtitle="Resultados de la validación del ETL y respuestas del ERP (datos ficticios)"
      actions={
        <>
          {actualizado && <span className="hidden text-xs text-slate-400 md:block">Actualizado a las {actualizado}</span>}
          <Button className="gap-2 bg-red-600 text-white hover:bg-red-700" disabled={cargandoAlgo} onClick={cargarTodo}>
            <RefreshCw className={cn("h-4 w-4", cargandoAlgo && "animate-spin")} /> Actualizar
          </Button>
        </>
      }
    >
      {/* Pestanas */}
      <nav className="mb-4 flex gap-1 overflow-x-auto border-b" role="tablist">
        {pestanas.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={pestana === p.id}
            onClick={() => setPestana(p.id)}
            className={cn(
              "-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 pb-2.5 pt-1 text-xs font-bold uppercase tracking-widest transition-colors",
              pestana === p.id ? "border-red-600 text-red-600" : "border-transparent text-slate-400 hover:border-slate-300 hover:text-slate-600",
            )}
          >
            {p.nombre}
            {p.n !== undefined && (
              <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] tabular-nums", pestana === p.id ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-500")}>{p.n}</span>
            )}
          </button>
        ))}
      </nav>

      {pestana === "documentos" && (
        <div className="space-y-4">
          {facturas.estado === "error" ? (
            <div className="rounded-xl border bg-white shadow-sm"><ErrorCarga mensaje={facturas.mensaje} onReintentar={cargarTodo} /></div>
          ) : (
            <>
              <Indicadores
                cargando={cargandoDocs}
                total={listaFacturas.length}
                monto={listaFacturas.reduce((s, f) => s + f.importeFactura, 0)}
                aprobados={conteoEstados.APROBADO}
                pendientes={conteoEstados.PENDIENTE}
                rechazados={conteoEstados.RECHAZADO}
                conErp={conErp}
                activo={tarjetaActiva}
                onElegir={elegirTarjeta}
              />

              <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <GraficoEstados
                  conteo={conteoEstados}
                  cargando={cargandoDocs}
                  activo={estado}
                  onElegir={(e) => { setEstado((x) => (x === e ? null : e)); irATabla(); }}
                />
                {errores.estado === "error" ? (
                  <div className="rounded-xl border bg-white shadow-sm"><ErrorCarga mensaje={errores.mensaje} onReintentar={cargarErrores} /></div>
                ) : (
                  <GraficoReglas
                    datos={datosReglas}
                    cargando={errores.estado === "cargando"}
                    activo={regla}
                    onElegir={(id) => { setRegla((x) => (x === id ? null : id)); irATabla(); }}
                  />
                )}
              </div>

              {/* Barra de filtros */}
              <div ref={tablaRef} className="scroll-mt-4 rounded-xl border bg-white shadow-sm">
                <div className="flex flex-wrap items-center gap-2 border-b p-3">
                  <div className="relative min-w-[220px] flex-1 lg:max-w-xs">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="N.º de documento o rendidor…" className="h-9 pl-9" aria-label="Buscar por número de documento o rendidor" />
                  </div>
                  <Select value={estado ?? "TODOS"} onValueChange={(v) => setEstado(v === "TODOS" ? null : (v as EstadoFactura))}>
                    <SelectTrigger className="h-9 w-[150px]" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos los estados</SelectItem>
                      <SelectItem value="APROBADO">Aprobado</SelectItem>
                      <SelectItem value="PENDIENTE">Pendiente</SelectItem>
                      <SelectItem value="RECHAZADO">Rechazado</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={regla ?? "TODAS"} onValueChange={(v) => setRegla(v === "TODAS" ? null : v)}>
                    <SelectTrigger className="h-9 w-[190px]" aria-label="Filtrar por regla"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODAS">Todas las reglas</SelectItem>
                      {REGLAS.map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={erp} onValueChange={(v) => setErp(v as FiltroErp)}>
                    <SelectTrigger className="h-9 w-[170px]" aria-label="Filtrar por respuesta del ERP"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Con y sin ERP</SelectItem>
                      <SelectItem value="CON">Con respuesta del ERP</SelectItem>
                      <SelectItem value="SIN">Sin respuesta del ERP</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="ml-auto flex items-center gap-2">
                    {hayFiltros && (
                      <Button variant="ghost" size="sm" className="gap-1.5 text-slate-500" onClick={limpiarFiltros}>
                        <FilterX className="h-4 w-4" /> Limpiar
                      </Button>
                    )}
                    <Button variant="outline" size="sm" className="gap-1.5" onClick={exportarCSV} disabled={filtradas.length === 0}>
                      <Download className="h-4 w-4" /> CSV
                    </Button>
                  </div>
                </div>

                {/* Filtros activos y acciones sobre la seleccion */}
                {(hayFiltros || seleccion.length > 0) && (
                  <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 px-3 py-2">
                    {estado && <Chip onQuitar={() => setEstado(null)}>Estado: {ETIQUETA_ESTADO[estado]}</Chip>}
                    {regla && <Chip onQuitar={() => setRegla(null)}>Regla: {reglaPorId(regla).nombre}</Chip>}
                    {erp !== "TODOS" && <Chip onQuitar={() => setErp("TODOS")}>{erp === "CON" ? "Con respuesta del ERP" : "Sin respuesta del ERP"}</Chip>}
                    {texto && <Chip onQuitar={() => setTexto("")}>Búsqueda: «{texto}»</Chip>}
                    {esAdmin && seleccion.length > 0 && (
                      <div className="ml-auto flex items-center gap-2">
                        <span className="text-xs text-slate-500">{seleccion.length} seleccionado(s)</span>
                        <Button size="sm" className="gap-1 bg-green-600 text-white hover:bg-green-700" disabled={guardando} onClick={() => procesarSeleccion("APROBADO")}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar
                        </Button>
                        <Button size="sm" variant="destructive" className="gap-1" disabled={guardando} onClick={() => procesarSeleccion("RECHAZADO")}>
                          <XCircle className="h-3.5 w-3.5" /> Rechazar
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {cargandoDocs ? (
                  <Cargando filas={8} />
                ) : listaFacturas.length === 0 ? (
                  <SinDatos titulo="Todavía no hay documentos">
                    Ejecuta el ETL (<code className="font-mono">python src/etl_aux_erp.py --una-vez</code>) para validar rendiciones y publicarlas aquí.
                  </SinDatos>
                ) : filtradas.length === 0 ? (
                  <SinDatos titulo="Ningún documento coincide con los filtros">
                    <Button variant="link" size="sm" onClick={limpiarFiltros}>Limpiar filtros</Button>
                  </SinDatos>
                ) : (
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        {esAdmin && (
                          <TableHead className="w-10">
                            <Checkbox
                              checked={seleccion.length > 0 && seleccion.length === filtradas.length}
                              onCheckedChange={(c) => setSeleccion(c ? filtradas.map((f) => f.nroFactura) : [])}
                              aria-label="Seleccionar todos"
                            />
                          </TableHead>
                        )}
                        <TableHead>Documento</TableHead>
                        <TableHead>Rendidor</TableHead>
                        <TableHead>Fecha</TableHead>
                        <TableHead className="text-right">Importe</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Hallazgos</TableHead>
                        <TableHead>ERP</TableHead>
                        <TableHead className="w-8" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtradas.map((f) => {
                        const hs = hallazgosPorDoc.get(f.nroFactura) ?? [];
                        const nErr = hs.filter((h) => h.nivel === "ERROR").length;
                        const nAdv = hs.length - nErr;
                        const sel = seleccion.includes(f.nroFactura);
                        return (
                          <TableRow
                            key={f.nroFactura}
                            onClick={() => setDetalle(f.nroFactura)}
                            className={cn("cursor-pointer", sel && "bg-red-50/60", detalle === f.nroFactura && "bg-slate-100")}
                          >
                            {esAdmin && (
                              <TableCell onClick={(e) => e.stopPropagation()}>
                                <Checkbox
                                  checked={sel}
                                  onCheckedChange={(c) => setSeleccion((p) => (c ? [...p, f.nroFactura] : p.filter((n) => n !== f.nroFactura)))}
                                  aria-label={`Seleccionar ${f.nroFactura}`}
                                />
                              </TableCell>
                            )}
                            <TableCell className="font-mono text-sm font-medium">{f.nroFactura}</TableCell>
                            <TableCell className="max-w-[200px] truncate text-sm" title={f.nombreProveedor}>{f.nombreProveedor}</TableCell>
                            <TableCell className="text-sm text-slate-500">{fecha(f.fechaFactura)}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">{pesos(f.importeFactura)}</TableCell>
                            <TableCell><InsigniaEstado estado={f.estadoFlexfield} /></TableCell>
                            <TableCell>
                              <div className="flex gap-1 text-xs">
                                {nErr > 0 && <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700" title="Errores">{nErr} err.</span>}
                                {nAdv > 0 && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-700" title="Advertencias">{nAdv} adv.</span>}
                                {hs.length === 0 && <span className="text-slate-300">—</span>}
                              </div>
                            </TableCell>
                            <TableCell><InsigniaErp estado={erpPorDoc.get(f.nroFactura)?.estadoErp} /></TableCell>
                            <TableCell><ChevronRight className="h-4 w-4 text-slate-300" /></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
                {!cargandoDocs && listaFacturas.length > 0 && (
                  <div className="border-t bg-slate-50 px-4 py-2 text-xs text-slate-400">
                    Mostrando {filtradas.length} de {listaFacturas.length} documentos · Haz clic en una fila para ver su detalle
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {pestana === "errores" && (
        <div className="rounded-xl border bg-white shadow-sm">
          <TablaErrores carga={errores} onReintentar={cargarErrores} onVer={setDetalle} />
        </div>
      )}
      {pestana === "respuestas" && (
        <div className="rounded-xl border bg-white shadow-sm">
          <TablaRespuestas carga={respuestas} onReintentar={cargarRespuestas} onVer={setDetalle} />
        </div>
      )}
      {pestana === "control" && (
        <div className="rounded-xl border bg-white shadow-sm">
          <LineaTiempoETL carga={control} onReintentar={cargarControl} />
        </div>
      )}

      <DetalleFactura nro={detalle} onCerrar={() => setDetalle(null)} puedeEditar={esAdmin} onCambiarEstado={cambiarEstado} />
    </AdminLayout>
  );
}

function Chip({ children, onQuitar }: { children: React.ReactNode; onQuitar: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-white py-0.5 pl-2.5 pr-1 text-xs text-slate-700">
      {children}
      <button onClick={onQuitar} className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Quitar filtro">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
