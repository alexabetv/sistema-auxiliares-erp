"use client";

/**
 * DashboardETL.tsx — Panel de Gestión de Facturas
 * Conectado a la base de datos via /api/*. Los estados, errores y respuestas del ERP
 * los publica el ETL (etl/src/etl_aux_erp.py) con el resultado real de la validacion.
 */

import { useEffect, useState, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import { useRouter } from "next/router";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  LayoutDashboard, FileText, AlertCircle, RefreshCw,
  CheckCircle2, XCircle, Clock, Download, Search,
  TrendingUp, TrendingDown, Zap, LogOut,
} from "lucide-react";

type EstadoFactura = "APROBADO" | "RECHAZADO" | "PENDIENTE";

interface Factura {
  nroFactura: string;
  nombreProveedor: string;
  importeFactura: number;
  fechaFactura: string;
  estadoFlexfield: EstadoFactura;
  descripcionEstado: string;
}

interface LineaFactura {
  nroLinea: number;
  descripcion: string;
  montoLinea: number;
}

interface ErrorETL {
  nroFactura: string;
  motivo: string;
  fecha: string;
}

interface Respuesta {
  nroFactura: string;
  estadoErp: string;
  fechaRespuesta: string;
}

interface ControlETL {
  id: string;
  fechaEjecucion: string;
  estado: string;
  registrosProcesados: number;
  duracionMs: number;
}

interface Resumen {
  total_facturas: number;
  aprobadas: number;
  rechazadas: number;
  pendientes: number;
  con_respuesta_erp: number;
  total_monto: number;
}

interface Toast {
  id: number;
  mensaje: string;
  tipo: "ok" | "error" | "info";
}

const calcularResumen = (facturas: Factura[], conRespuestaErp: number): Resumen => ({
  total_facturas: facturas.length,
  aprobadas: facturas.filter(f => f.estadoFlexfield === "APROBADO").length,
  rechazadas: facturas.filter(f => f.estadoFlexfield === "RECHAZADO").length,
  pendientes: facturas.filter(f => f.estadoFlexfield === "PENDIENTE").length,
  con_respuesta_erp: conRespuestaErp,
  total_monto: facturas.reduce((s, f) => s + f.importeFactura, 0),
});

const useContadorAnimado = (valor: number, duracion = 1000) => {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let frame: number;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duracion, 1);
      const eased = 1 - (1 - progress) ** 2;
      setCount(Math.floor(eased * valor));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [valor, duracion]);
  return count;
};

const FilaVacia = ({ columnas, texto }: { columnas: number; texto: string }) => (
  <TableRow>
    <TableCell colSpan={columnas} className="text-center py-12 text-gray-400">{texto}</TableCell>
  </TableRow>
);

const SkeletonRow = () => (
  <TableRow className="animate-pulse">
    {Array.from({ length: 7 }).map((_, i) => (
      <TableCell key={i}><div className="h-4 bg-gray-200 rounded w-full" /></TableCell>
    ))}
  </TableRow>
);

const EstadoBadge = ({ estado }: { estado: EstadoFactura }) => {
  const cfg = {
    APROBADO:  { cls: "bg-green-100 text-green-700 border-green-200",  Icon: CheckCircle2 },
    RECHAZADO: { cls: "bg-red-100   text-red-700   border-red-200",    Icon: XCircle      },
    PENDIENTE: { cls: "bg-amber-100 text-amber-700 border-amber-200",  Icon: Clock        },
  }[estado];
  const { cls, Icon } = cfg;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold border ${cls}`}>
      <Icon className="w-3 h-3" />
      {estado}
    </span>
  );
};

export default function DashboardETL() {
  const { status } = useSession();
  const router = useRouter();

  const [facturas,    setFacturas]    = useState<Factura[]>([]);
  const [errores,     setErrores]     = useState<ErrorETL[] | null>(null);
  const [respuestas,  setRespuestas]  = useState<Respuesta[]>([]);
  const [control,     setControl]     = useState<ControlETL[] | null>(null);
  const [resumen,     setResumen]     = useState<Resumen>({ total_facturas: 0, aprobadas: 0, rechazadas: 0, pendientes: 0, con_respuesta_erp: 0, total_monto: 0 });
  const [tab,            setTab]            = useState<"facturas"|"errores"|"respuestas"|"control">("facturas");
  const [cargando,       setCargando]       = useState(true);
  const [buscar,         setBuscar]         = useState("");
  const [filtroEstado,   setFiltroEstado]   = useState<string>("TODOS");
  const [seleccionadas,  setSeleccionadas]  = useState<string[]>([]);
  const [cargandoAccion, setCargandoAccion] = useState(false);
  const [modalOpen,      setModalOpen]      = useState(false);
  const [facturaActual,  setFacturaActual]  = useState("");
  const [lineas,         setLineas]         = useState<LineaFactura[]>([]);
  const [toasts,         setToasts]         = useState<Toast[]>([]);
  const [horaActualizacion, setHoraActualizacion] = useState<string>("");

  useEffect(() => {
    if (status === "unauthenticated") router.push("/");
  }, [status, router]);

  const mostrarToast = (mensaje: string, tipo: Toast["tipo"] = "ok") => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, mensaje, tipo }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  };

  const cargarFacturas = useCallback(async () => {
    setCargando(true);
    try {
      const [resFacturas, resRespuestas, resErrores, resControl] = await Promise.all([
        fetch("/api/facturas"),
        fetch("/api/respuestas"),
        fetch("/api/errores"),
        fetch("/api/control"),
      ]);
      if (!resFacturas.ok || !resRespuestas.ok) throw new Error();
      const dataFacturas: Factura[] = await resFacturas.json();
      const dataRespuestas: Respuesta[] = await resRespuestas.json();
      setFacturas(dataFacturas);
      setRespuestas(dataRespuestas);
      setErrores(resErrores.ok ? await resErrores.json() : []);
      setControl(resControl.ok ? await resControl.json() : []);
      setResumen(calcularResumen(dataFacturas, dataRespuestas.length));
      setHoraActualizacion(new Date().toLocaleTimeString("es-CL"));
    } catch {
      mostrarToast("No se pudieron cargar los datos", "error");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated") cargarFacturas();
  }, [status, cargarFacturas]);

  const fmt = (n: number | undefined) =>
    n !== undefined ? Number(n).toLocaleString("es-CL") : "—";

  const facturasFiltradas = facturas.filter(f => {
    const matchTexto = buscar === "" ||
      f.nroFactura.toLowerCase().includes(buscar.toLowerCase()) ||
      f.nombreProveedor.toLowerCase().includes(buscar.toLowerCase());
    const matchEstado = filtroEstado === "TODOS" || f.estadoFlexfield === filtroEstado;
    return matchTexto && matchEstado;
  });

  const procesarEnMasa = async (nuevoEstado: EstadoFactura) => {
    if (!confirm(`¿Marcar ${seleccionadas.length} facturas como ${nuevoEstado}?`)) return;
    setCargandoAccion(true);
    try {
      const res = await fetch("/api/facturas/actualizar-estado", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nroFacturas: seleccionadas, nuevoEstado }),
      });
      if (!res.ok) throw new Error();
      await cargarFacturas();
      setSeleccionadas([]);
      mostrarToast(`Facturas marcadas como ${nuevoEstado}`, nuevoEstado === "APROBADO" ? "ok" : "error");
    } catch {
      mostrarToast("No se pudo actualizar el estado", "error");
    } finally {
      setCargandoAccion(false);
    }
  };

  const verLineas = async (nro: string) => {
    setFacturaActual(nro);
    setLineas([]);
    setModalOpen(true);
    const res = await fetch(`/api/facturas/${nro}/lineas`);
    if (res.ok) setLineas(await res.json());
  };

  const cargarTab = async (t: typeof tab) => {
    setTab(t);
    if (t === "errores" && errores === null) {
      const res = await fetch("/api/errores");
      setErrores(res.ok ? await res.json() : []);
    }
    if (t === "control" && control === null) {
      const res = await fetch("/api/control");
      setControl(res.ok ? await res.json() : []);
    }
  };

  const exportarCSV = () => {
    if (!facturasFiltradas.length) return;
    const cols: (keyof Factura)[] = ["nroFactura","nombreProveedor","importeFactura","fechaFactura","estadoFlexfield","descripcionEstado"];
    const blob = new Blob(
      ["\uFEFF" + [cols.join(";"), ...facturasFiltradas.map(f => cols.map(c => String(f[c] ?? "")).join(";"))].join("\n")],
      { type: "text/csv;charset=utf-8;" }
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `facturas_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    mostrarToast("CSV exportado exitosamente", "info");
  };

  if (status === "loading") {
    return <div className="min-h-screen flex items-center justify-center text-gray-400">Cargando sesión...</div>;
  }

  return (
    <AdminLayout title="Gestión de facturas y procesos contables">
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-gray-100 font-sans">
        {/* TOASTS */}
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map(t => (
            <div key={t.id} className={`px-4 py-3 rounded-lg shadow-lg text-sm font-medium text-white animate-in slide-in-from-right fade-in duration-300 ${t.tipo === "ok" ? "bg-green-600" : t.tipo === "error" ? "bg-red-600" : "bg-blue-600"}`}>
              {t.mensaje}
            </div>
          ))}
        </div>

        {/* HEADER */}
        <header className="bg-white border-b shadow-sm sticky top-0 z-40">
          <div className="flex justify-between items-center px-6 py-3">
            <div>
              <h1 className="font-bold text-red-600 text-lg leading-tight">Rendiciones</h1>
              <p className="text-xs text-gray-400">Panel de gestión contable — resultados del ETL (datos ficticios)</p>
            </div>
            <div className="flex items-center gap-3">
              {horaActualizacion && (
                <span className="text-xs text-gray-400 hidden md:block">
                  Última actualización: {horaActualizacion}
                </span>
              )}
              <Button className="bg-red-600 hover:bg-red-700 text-white gap-2" disabled={cargando} onClick={cargarFacturas}>
                <RefreshCw className={`w-4 h-4 ${cargando ? "animate-spin" : ""}`} />
                Actualizar
              </Button>
              <Button variant="outline" className="gap-2" onClick={() => signOut({ callbackUrl: "/" })}>
                <LogOut className="w-4 h-4" /> Salir
              </Button>
            </div>
          </div>
        </header>

        <KPICards resumen={resumen} fmt={fmt} />

        {/* TABS */}
        <nav className="flex gap-1 px-6 mt-6 border-b bg-white">
          {(["facturas","errores","respuestas","control"] as const).map(t => (
            <button key={t} onClick={() => cargarTab(t)}
              className={`pb-3 pt-2 px-4 text-xs font-bold uppercase tracking-widest transition-all duration-200 border-b-2 -mb-px ${tab === t ? "border-red-600 text-red-600" : "border-transparent text-gray-400 hover:text-gray-600 hover:border-gray-300"}`}>
              {t === "facturas"   && "Facturas"}
              {t === "errores"    && "Errores"}
              {t === "respuestas" && "Respuestas"}
              {t === "control"    && "ETL Control"}
            </button>
          ))}
        </nav>

        {/* PANEL: FACTURAS */}
        {tab === "facturas" && (
          <section className="px-6 mt-6 space-y-4 pb-12">
            <div className="flex flex-wrap gap-3 items-center">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                <Input placeholder="Buscar factura o proveedor..." value={buscar} onChange={e => setBuscar(e.target.value)} className="pl-9 w-72" />
              </div>
              <Select value={filtroEstado} onValueChange={setFiltroEstado}>
                <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los estados</SelectItem>
                  <SelectItem value="APROBADO">✅ Aprobado</SelectItem>
                  <SelectItem value="RECHAZADO">❌ Rechazado</SelectItem>
                  <SelectItem value="PENDIENTE">⏳ Pendiente</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" onClick={exportarCSV} className="gap-2">
                <Download className="w-4 h-4" /> Exportar CSV
              </Button>
              {seleccionadas.length > 0 && (
                <div className="flex gap-2 ml-auto">
                  <span className="text-xs text-gray-500 self-center">{seleccionadas.length} seleccionada(s)</span>
                  <Button className="bg-green-600 hover:bg-green-700 text-white gap-1" onClick={() => procesarEnMasa("APROBADO")} disabled={cargandoAccion}>
                    {cargandoAccion ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                    Aprobar ({seleccionadas.length})
                  </Button>
                  <Button variant="destructive" onClick={() => procesarEnMasa("RECHAZADO")} disabled={cargandoAccion} className="gap-1">
                    {cargandoAccion ? <RefreshCw className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
                    Rechazar
                  </Button>
                </div>
              )}
            </div>
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
              <Table>
                <TableHeader className="bg-gray-50">
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox checked={facturasFiltradas.length > 0 && seleccionadas.length === facturasFiltradas.length} onCheckedChange={checked => setSeleccionadas(checked ? facturasFiltradas.map(f => f.nroFactura) : [])} aria-label="Seleccionar todas" />
                    </TableHead>
                    <TableHead>Factura</TableHead>
                    <TableHead>Proveedor</TableHead>
                    <TableHead className="text-right">Importe</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cargando
                    ? Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
                    : facturasFiltradas.length === 0
                      ? <TableRow><TableCell colSpan={7} className="text-center py-12 text-gray-400">No se encontraron facturas con los filtros aplicados.</TableCell></TableRow>
                      : facturasFiltradas.map((f) => {
                        const isSelected = seleccionadas.includes(f.nroFactura);
                        return (
                          <TableRow key={f.nroFactura} className={`transition-colors hover:bg-slate-50 ${isSelected ? "bg-red-50 hover:bg-red-50" : ""}`}>
                            <TableCell>
                              <Checkbox checked={isSelected} onCheckedChange={checked => setSeleccionadas(prev => checked ? [...prev, f.nroFactura] : prev.filter(id => id !== f.nroFactura))} />
                            </TableCell>
                            <TableCell className="font-mono font-medium text-sm">{f.nroFactura}</TableCell>
                            <TableCell className="max-w-[180px] truncate text-sm" title={f.nombreProveedor}>{f.nombreProveedor}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">${fmt(f.importeFactura)}</TableCell>
                            <TableCell className="text-gray-500 text-sm">{new Date(f.fechaFactura).toLocaleDateString("es-CL")}</TableCell>
                            <TableCell className="max-w-[260px]">
                              <EstadoBadge estado={f.estadoFlexfield} />
                              {f.estadoFlexfield !== "APROBADO" && f.descripcionEstado && (
                                <p className="mt-1 text-xs text-gray-500 line-clamp-2" title={f.descripcionEstado}>{f.descripcionEstado}</p>
                              )}
                            </TableCell>
                            <TableCell>
                              <Button size="sm" variant="ghost" className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 text-xs" onClick={() => verLineas(f.nroFactura)}>Ver detalle</Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                </TableBody>
              </Table>
              {!cargando && <div className="px-4 py-2 border-t bg-gray-50 text-xs text-gray-400">Mostrando {facturasFiltradas.length} de {facturas.length} facturas</div>}
            </div>
          </section>
        )}

        {/* PANEL: ERRORES */}
        {tab === "errores" && (
          <section className="px-6 mt-6 pb-12">
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
              <Table>
                <TableHeader className="bg-red-50"><TableRow><TableHead>Factura</TableHead><TableHead>Motivo del error</TableHead><TableHead>Fecha</TableHead></TableRow></TableHeader>
                <TableBody>
                  {errores === null ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />) : errores.length === 0 ? <FilaVacia columnas={3} texto="No hay errores registrados. Ejecuta el ETL para validar archivos." /> : errores.map((e, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-mono">{e.nroFactura}</TableCell>
                      <TableCell><span className={`flex items-center gap-2 ${e.motivo.startsWith("[ADVERTENCIA]") ? "text-amber-600" : "text-red-600"}`}><AlertCircle className="w-4 h-4 flex-shrink-0" />{e.motivo}</span></TableCell>
                      <TableCell className="text-gray-500">{new Date(e.fecha).toLocaleDateString("es-CL")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        )}

        {/* PANEL: RESPUESTAS ERP */}
        {tab === "respuestas" && (
          <section className="px-6 mt-6 pb-12">
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
              <Table>
                <TableHeader className="bg-blue-50"><TableRow><TableHead>Factura</TableHead><TableHead>Estado en ERP</TableHead><TableHead>Fecha respuesta</TableHead></TableRow></TableHeader>
                <TableBody>
                  {cargando ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />) : respuestas.length === 0 ? <FilaVacia columnas={3} texto="Aún no hay respuestas del ERP." /> : respuestas.map((r, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-mono">{r.nroFactura}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-1 rounded text-xs font-bold ${r.estadoErp === "CONTABILIZADO" ? "bg-green-100 text-green-700" : r.estadoErp === "RECHAZADO_ERP" ? "bg-red-100 text-red-700" : r.estadoErp === "REVISION_ERP" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>{r.estadoErp}</span>
                      </TableCell>
                      <TableCell className="text-gray-500">{new Date(r.fechaRespuesta).toLocaleDateString("es-CL")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        )}

        {/* PANEL: CONTROL ETL */}
        {tab === "control" && (
          <section className="px-6 mt-6 pb-12">
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
              <Table>
                <TableHeader className="bg-purple-50"><TableRow><TableHead>ID</TableHead><TableHead>Fecha ejecución</TableHead><TableHead>Estado</TableHead><TableHead className="text-right">Registros</TableHead><TableHead className="text-right">Duración</TableHead></TableRow></TableHeader>
                <TableBody>
                  {control === null ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />) : control.length === 0 ? <FilaVacia columnas={5} texto="El ETL aún no se ha ejecutado." /> : control.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono text-gray-400 text-xs">{c.id.slice(0,8)}</TableCell>
                      <TableCell>{new Date(c.fechaEjecucion).toLocaleString("es-CL")}</TableCell>
                      <TableCell>
                        <span className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-bold w-fit ${c.estado === "EXITOSO" ? "bg-green-100 text-green-700" : c.estado === "FALLIDO" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                          {c.estado === "EXITOSO" && <CheckCircle2 className="w-3 h-3" />}
                          {c.estado === "FALLIDO" && <XCircle className="w-3 h-3" />}
                          {c.estado === "CON_ERRORES" && <AlertCircle className="w-3 h-3" />}
                          {c.estado}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.registrosProcesados}</TableCell>
                      <TableCell className="text-right tabular-nums text-gray-500">{c.duracionMs} ms</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>
        )}

        {/* MODAL: LÍNEAS */}
        <Dialog open={modalOpen} onOpenChange={setModalOpen}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="text-red-600 flex items-center gap-2">
                <FileText className="w-5 h-5" /> Líneas de Factura: {facturaActual}
              </DialogTitle>
            </DialogHeader>
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader className="bg-gray-50"><TableRow><TableHead className="w-12">#</TableHead><TableHead>Descripción</TableHead><TableHead className="text-right">Monto</TableHead></TableRow></TableHeader>
                <TableBody>
                  {lineas.length === 0
                    ? Array.from({ length: 3 }).map((_, i) => (
                      <TableRow key={i} className="animate-pulse">
                        <TableCell><div className="h-4 bg-gray-200 rounded w-4" /></TableCell>
                        <TableCell><div className="h-4 bg-gray-200 rounded w-40" /></TableCell>
                        <TableCell><div className="h-4 bg-gray-200 rounded w-16 ml-auto" /></TableCell>
                      </TableRow>
                    ))
                    : lineas.map((l) => (
                      <TableRow key={l.nroLinea}>
                        <TableCell className="text-gray-400 font-mono">{l.nroLinea}</TableCell>
                        <TableCell>{l.descripcion}</TableCell>
                        <TableCell className="text-right font-bold tabular-nums">${fmt(l.montoLinea)}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
            {lineas.length > 0 && (
              <div className="flex justify-between items-center pt-2 border-t text-sm font-bold">
                <span>Total</span>
                <span className="text-red-600 text-base">${fmt(lineas.reduce((s, l) => s + l.montoLinea, 0))}</span>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}

function KPICards({ resumen, fmt }: { resumen: Resumen; fmt: (n: number) => string }) {
  const total     = useContadorAnimado(resumen.total_facturas);
  const aprobadas = useContadorAnimado(resumen.aprobadas);
  const rechazadas= useContadorAnimado(resumen.rechazadas);
  const pendientes= useContadorAnimado(resumen.pendientes);
  const erp       = useContadorAnimado(resumen.con_respuesta_erp);

  const cards = [
    { label: "Total facturas", value: total,               display: String(total),                   icon: LayoutDashboard, color: "text-slate-600",   bg: "bg-slate-100",   border: "border-slate-200",  trend: null },
    { label: "Aprobadas",      value: aprobadas,           display: String(aprobadas),                icon: CheckCircle2,    color: "text-green-600",   bg: "bg-green-50",    border: "border-green-200",  trend: <TrendingUp className="w-3 h-3 text-green-500" /> },
    { label: "Rechazadas",     value: rechazadas,          display: String(rechazadas),               icon: XCircle,         color: "text-red-600",     bg: "bg-red-50",      border: "border-red-200",    trend: <TrendingDown className="w-3 h-3 text-red-500" /> },
    { label: "Pendientes",     value: pendientes,          display: String(pendientes),               icon: Clock,           color: "text-amber-600",   bg: "bg-amber-50",    border: "border-amber-200",  trend: null },
    { label: "Con resp. ERP",  value: erp,                 display: String(erp),                     icon: RefreshCw,       color: "text-purple-600",  bg: "bg-purple-50",   border: "border-purple-200", trend: null },
    { label: "Monto total",    value: resumen.total_monto, display: `$${fmt(resumen.total_monto)}`,   icon: FileText,        color: "text-emerald-600", bg: "bg-emerald-50",  border: "border-emerald-200",trend: <Zap className="w-3 h-3 text-emerald-500" /> },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 px-6 mt-6">
      {cards.map((c, i) => {
        const Icon = c.icon;
        return (
          <Card key={i} className={`border ${c.border} hover:shadow-lg transition-all duration-300 hover:-translate-y-1 cursor-default`}>
            <CardContent className={`pt-4 pb-3 ${c.bg} rounded-xl flex flex-col gap-2`}>
              <div className="flex justify-between items-start">
                <span className="text-xs text-gray-500 font-medium leading-tight">{c.label}</span>
                <Icon className={`w-4 h-4 ${c.color} flex-shrink-0`} />
              </div>
              <div className={`text-xl font-bold ${c.color} tabular-nums leading-none`}>{c.display}</div>
              <div className="h-1 bg-white/60 rounded-full overflow-hidden">
                <div className={`h-1 rounded-full ${c.color.replace("text", "bg")} transition-all duration-1000 ease-out`} style={{ width: `${Math.min(100, (c.value / (cards[0].value || 1)) * 100)}%` }} />
              </div>
              {c.trend && <div className="flex items-center gap-1 text-xs text-gray-400">{c.trend}<span>vs. mes anterior</span></div>}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
