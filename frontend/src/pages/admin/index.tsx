"use client";

/**
 * DashboardETL.tsx — Panel de Gestión de Facturas TVN
 * VERSIÓN MAQUETA: sin backend, sin next-auth
 */

import { useEffect, useState } from "react";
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
  TrendingUp, TrendingDown, Zap,
} from "lucide-react";

type EstadoFactura = "APROBADO" | "RECHAZADO" | "PENDIENTE";

interface Factura {
  nro_factura: string;
  nombre_proveedor: string;
  importe_factura: number;
  fecha_factura: string;
  estado_flexfield: EstadoFactura;
  descripcion_estado: string;
}

interface LineaFactura {
  nro_linea: number;
  descripcion: string;
  monto_linea: number;
}

interface ErrorETL {
  nro_factura: string;
  motivo: string;
  fecha: string;
}

interface Respuesta {
  nro_factura: string;
  estado_erp: string;
  fecha_respuesta: string;
}

interface ControlETL {
  id: number;
  fecha_ejecucion: string;
  estado: string;
  registros_procesados: number;
  duracion_ms: number;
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

const MOCK_FACTURAS: Factura[] = [
  { nro_factura: "F-0001", nombre_proveedor: "Boris Dimitri Lopez Jara",           importe_factura: 1_240_000, fecha_factura: "2024-03-01", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0002", nombre_proveedor: "Juan Alfredo Irarrazaval Rodriguez",  importe_factura: 875_500,   fecha_factura: "2024-03-02", estado_flexfield: "PENDIENTE", descripcion_estado: "Esperando validación fiscal" },
  { nro_factura: "F-0003", nombre_proveedor: "Oscar Ignacio Diaz Vargas",           importe_factura: 320_000,   fecha_factura: "2024-03-03", estado_flexfield: "RECHAZADO", descripcion_estado: "RUT no coincide con SII" },
  { nro_factura: "F-0004", nombre_proveedor: "Sandra Del Pino Gonzalez",            importe_factura: 95_000,    fecha_factura: "2024-03-04", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0005", nombre_proveedor: "Daniela Andrea Pino Ardissoni",       importe_factura: 2_100_000, fecha_factura: "2024-03-05", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0006", nombre_proveedor: "Carlos Encina",                       importe_factura: 560_000,   fecha_factura: "2024-03-06", estado_flexfield: "PENDIENTE", descripcion_estado: "En revisión contable" },
  { nro_factura: "F-0007", nombre_proveedor: "Romyna Cerda",                        importe_factura: 180_000,   fecha_factura: "2024-03-07", estado_flexfield: "RECHAZADO", descripcion_estado: "Monto no concuerda con OC" },
  { nro_factura: "F-0008", nombre_proveedor: "Joan Marcel Higuera Salvo",           importe_factura: 750_000,   fecha_factura: "2024-03-08", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0009", nombre_proveedor: "Juan Alfredo Irarrazaval Rodriguez",  importe_factura: 430_000,   fecha_factura: "2024-03-09", estado_flexfield: "PENDIENTE", descripcion_estado: "Esperando firma jefatura" },
  { nro_factura: "F-0010", nombre_proveedor: "Boris Dimitri Lopez Jara",            importe_factura: 1_800_000, fecha_factura: "2024-03-10", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0011", nombre_proveedor: "Juan Alfredo Irarrazaval Rodriguez",  importe_factura: 210_000,   fecha_factura: "2024-03-11", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0012", nombre_proveedor: "Boris Dimitri Lopez Jara",            importe_factura: 390_000,   fecha_factura: "2024-03-12", estado_flexfield: "RECHAZADO", descripcion_estado: "Proveedor inhabilitado" },
  { nro_factura: "F-0013", nombre_proveedor: "Boris Dimitri Lopez Jara",            importe_factura: 3_200_000, fecha_factura: "2024-03-13", estado_flexfield: "PENDIENTE", descripcion_estado: "Monto requiere segunda validación" },
  { nro_factura: "F-0014", nombre_proveedor: "Boris Dimitri Lopez Jara",            importe_factura: 48_000,    fecha_factura: "2024-03-14", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0015", nombre_proveedor: "Boris Dimitri Lopez Jara",            importe_factura: 670_000,   fecha_factura: "2024-03-15", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0016", nombre_proveedor: "Carlos Encina",                       importe_factura: 1_450_000, fecha_factura: "2024-03-16", estado_flexfield: "PENDIENTE", descripcion_estado: "Verificación de contrato" },
  { nro_factura: "F-0017", nombre_proveedor: "Romyna Cerda",                        importe_factura: 280_000,   fecha_factura: "2024-03-17", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0018", nombre_proveedor: "Carlos Encina",                       importe_factura: 120_000,   fecha_factura: "2024-03-18", estado_flexfield: "RECHAZADO", descripcion_estado: "Factura duplicada" },
  { nro_factura: "F-0019", nombre_proveedor: "Romyna Cerda",                        importe_factura: 950_000,   fecha_factura: "2024-03-19", estado_flexfield: "APROBADO",  descripcion_estado: "Procesado OK" },
  { nro_factura: "F-0020", nombre_proveedor: "Romyna Cerda",                        importe_factura: 2_350_000, fecha_factura: "2024-03-20", estado_flexfield: "PENDIENTE", descripcion_estado: "En revisión gerencia" },
];

const calcularResumen = (facturas: Factura[]): Resumen => ({
  total_facturas:    facturas.length,
  aprobadas:         facturas.filter(f => f.estado_flexfield === "APROBADO").length,
  rechazadas:        facturas.filter(f => f.estado_flexfield === "RECHAZADO").length,
  pendientes:        facturas.filter(f => f.estado_flexfield === "PENDIENTE").length,
  con_respuesta_erp: facturas.filter(f => f.estado_flexfield === "APROBADO").length - 3,
  total_monto:       facturas.reduce((s, f) => s + f.importe_factura, 0),
});

const mockLineas = (nro: string): LineaFactura[] => [
  { nro_linea: 1, descripcion: "Servicio principal — " + nro, monto_linea: 500_000 },
  { nro_linea: 2, descripcion: "Materiales asociados",        monto_linea: 230_000 },
  { nro_linea: 3, descripcion: "IVA (19%)",                   monto_linea: 138_700 },
];

const MOCK_ERRORES: ErrorETL[] = [
  { nro_factura: "F-0003", motivo: "RUT no coincide con SII",         fecha: "2024-03-03" },
  { nro_factura: "F-0007", motivo: "Monto no concuerda con OC",       fecha: "2024-03-07" },
  { nro_factura: "F-0012", motivo: "Proveedor inhabilitado en SII",   fecha: "2024-03-12" },
  { nro_factura: "F-0018", motivo: "Factura duplicada en el sistema", fecha: "2024-03-18" },
];

const MOCK_RESPUESTAS: Respuesta[] = [
  { nro_factura: "F-0001", estado_erp: "CONTABILIZADO", fecha_respuesta: "2024-03-02" },
  { nro_factura: "F-0004", estado_erp: "CONTABILIZADO", fecha_respuesta: "2024-03-05" },
  { nro_factura: "F-0005", estado_erp: "CONTABILIZADO", fecha_respuesta: "2024-03-06" },
  { nro_factura: "F-0008", estado_erp: "EN_PROCESO",    fecha_respuesta: "2024-03-09" },
  { nro_factura: "F-0010", estado_erp: "CONTABILIZADO", fecha_respuesta: "2024-03-11" },
  { nro_factura: "F-0014", estado_erp: "CONTABILIZADO", fecha_respuesta: "2024-03-15" },
  { nro_factura: "F-0019", estado_erp: "REVISION_ERP",  fecha_respuesta: "2024-03-20" },
];

const MOCK_CONTROL: ControlETL[] = [
  { id: 1, fecha_ejecucion: "2024-03-20 08:00", estado: "EXITOSO",     registros_procesados: 20, duracion_ms: 1234 },
  { id: 2, fecha_ejecucion: "2024-03-19 08:00", estado: "EXITOSO",     registros_procesados: 18, duracion_ms: 980  },
  { id: 3, fecha_ejecucion: "2024-03-18 08:00", estado: "CON_ERRORES", registros_procesados: 15, duracion_ms: 2100 },
  { id: 4, fecha_ejecucion: "2024-03-17 08:00", estado: "EXITOSO",     registros_procesados: 22, duracion_ms: 1100 },
  { id: 5, fecha_ejecucion: "2024-03-16 08:00", estado: "FALLIDO",     registros_procesados: 0,  duracion_ms: 300  },
];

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
  const [facturas,    setFacturas]    = useState<Factura[]>([]);
  const [errores,     setErrores]     = useState<ErrorETL[]>([]);
  const [respuestas,  setRespuestas]  = useState<Respuesta[]>([]);
  const [control,     setControl]     = useState<ControlETL[]>([]);
  const [resumen,     setResumen]     = useState<Resumen>(calcularResumen(MOCK_FACTURAS));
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

  // ── FIX HYDRATION ──────────────────────────────────────────────────────────
  // new Date() produce valores distintos en servidor y cliente → error de hydration.
  // Solución: inicializar como string vacío y asignar la hora solo en useEffect
  // (que solo corre en el cliente, nunca en SSR).
  const [horaActualizacion, setHoraActualizacion] = useState<string>("");
  useEffect(() => {
    setHoraActualizacion(new Date().toLocaleTimeString("es-CL"));
  }, []);
  // ──────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    const t = setTimeout(() => { setFacturas(MOCK_FACTURAS); setCargando(false); }, 900);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => { setResumen(calcularResumen(facturas)); }, [facturas]);

  const fmt = (n: number | undefined) =>
    n !== undefined ? Number(n).toLocaleString("es-CL") : "—";

  const mostrarToast = (mensaje: string, tipo: Toast["tipo"] = "ok") => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, mensaje, tipo }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  };

  const facturasFiltradas = facturas.filter(f => {
    const matchTexto = buscar === "" ||
      f.nro_factura.toLowerCase().includes(buscar.toLowerCase()) ||
      f.nombre_proveedor.toLowerCase().includes(buscar.toLowerCase());
    const matchEstado = filtroEstado === "TODOS" || f.estado_flexfield === filtroEstado;
    return matchTexto && matchEstado;
  });

  const procesarEnMasa = async (nuevoEstado: EstadoFactura) => {
    if (!confirm(`¿Marcar ${seleccionadas.length} facturas como ${nuevoEstado}?`)) return;
    setCargandoAccion(true);
    await new Promise(r => setTimeout(r, 1000));
    setFacturas(prev =>
      prev.map(f =>
        seleccionadas.includes(f.nro_factura)
          ? { ...f, estado_flexfield: nuevoEstado, descripcion_estado: nuevoEstado === "APROBADO" ? "Aprobado manualmente" : "Rechazado manualmente" }
          : f
      )
    );
    setSeleccionadas([]);
    setCargandoAccion(false);
    mostrarToast(`${seleccionadas.length} facturas marcadas como ${nuevoEstado}`, nuevoEstado === "APROBADO" ? "ok" : "error");
  };

  const verLineas = (nro: string) => {
    setFacturaActual(nro);
    setLineas([]);
    setModalOpen(true);
    setTimeout(() => setLineas(mockLineas(nro)), 400);
  };

  const cargarTab = (t: typeof tab) => {
    setTab(t);
    if (t === "errores"    && !errores.length)   setTimeout(() => setErrores(MOCK_ERRORES),       300);
    if (t === "respuestas" && !respuestas.length) setTimeout(() => setRespuestas(MOCK_RESPUESTAS), 300);
    if (t === "control"    && !control.length)    setTimeout(() => setControl(MOCK_CONTROL),       300);
  };

  const actualizarDatos = () => {
    setCargando(true);
    setTimeout(() => {
      setFacturas(MOCK_FACTURAS);
      setCargando(false);
      setHoraActualizacion(new Date().toLocaleTimeString("es-CL"));
      mostrarToast("Datos actualizados");
    }, 800);
  };

  const exportarCSV = () => {
    if (!facturasFiltradas.length) return;
    const cols: (keyof Factura)[] = ["nro_factura","nombre_proveedor","importe_factura","fecha_factura","estado_flexfield","descripcion_estado"];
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

  return (
    <AdminLayout title="Gestión de facturas y procesos contables TVN"
    >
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
            <div className="flex items-center gap-4">
              <img src="/TVN_Logo_Rojo.svg" className="h-8 transition-transform hover:scale-105" alt="Logo TVN" onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
              <div>
                <h1 className="font-bold text-red-600 text-lg leading-tight">Rendiciones</h1>
                <p className="text-xs text-gray-400">Panel de gestión contable</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {/* Renderizado condicional: evita mismatch SSR/cliente */}
              {horaActualizacion && (
                <span className="text-xs text-gray-400 hidden md:block">
                  Última actualización: {horaActualizacion}
                </span>
              )}
              <Button className="bg-red-600 hover:bg-red-700 text-white gap-2 transition-all hover:shadow-md active:scale-95" disabled={cargando} onClick={actualizarDatos}>
                <RefreshCw className={`w-4 h-4 ${cargando ? "animate-spin" : ""}`} />
                Actualizar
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
                <div className="flex gap-2 ml-auto animate-in fade-in zoom-in duration-200">
                  <span className="text-xs text-gray-500 self-center">{seleccionadas.length} seleccionada(s)</span>
                  <Button className="bg-green-600 hover:bg-green-700 text-white gap-1 active:scale-95 transition-all" onClick={() => procesarEnMasa("APROBADO")} disabled={cargandoAccion}>
                    {cargandoAccion ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                    Aprobar ({seleccionadas.length})
                  </Button>
                  <Button variant="destructive" onClick={() => procesarEnMasa("RECHAZADO")} disabled={cargandoAccion} className="gap-1 active:scale-95 transition-all">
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
                      <Checkbox checked={facturasFiltradas.length > 0 && seleccionadas.length === facturasFiltradas.length} onCheckedChange={checked => setSeleccionadas(checked ? facturasFiltradas.map(f => f.nro_factura) : [])} aria-label="Seleccionar todas" />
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
                      : facturasFiltradas.map((f, idx) => {
                        const isSelected = seleccionadas.includes(f.nro_factura);
                        return (
                          <TableRow key={f.nro_factura} style={{ animationDelay: `${idx * 40}ms` }} className={`animate-in fade-in slide-in-from-bottom-1 duration-300 transition-colors hover:bg-slate-50 ${isSelected ? "bg-red-50 hover:bg-red-50" : ""}`}>
                            <TableCell>
                              <Checkbox checked={isSelected} onCheckedChange={checked => setSeleccionadas(prev => checked ? [...prev, f.nro_factura] : prev.filter(id => id !== f.nro_factura))} />
                            </TableCell>
                            <TableCell className="font-mono font-medium text-sm">{f.nro_factura}</TableCell>
                            <TableCell className="max-w-[180px] truncate text-sm" title={f.nombre_proveedor}>{f.nombre_proveedor}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">${fmt(f.importe_factura)}</TableCell>
                            <TableCell className="text-gray-500 text-sm">{f.fecha_factura}</TableCell>
                            <TableCell><EstadoBadge estado={f.estado_flexfield} /></TableCell>
                            <TableCell>
                              <Button size="sm" variant="ghost" className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 text-xs" onClick={() => verLineas(f.nro_factura)}>Ver detalle</Button>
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
                  {errores.length === 0 ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />) : errores.map((e, idx) => (
                    <TableRow key={idx} style={{ animationDelay: `${idx * 60}ms` }} className="animate-in fade-in duration-300">
                      <TableCell className="font-mono">{e.nro_factura}</TableCell>
                      <TableCell><span className="flex items-center gap-2 text-red-600"><AlertCircle className="w-4 h-4 flex-shrink-0" />{e.motivo}</span></TableCell>
                      <TableCell className="text-gray-500">{e.fecha}</TableCell>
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
                  {respuestas.length === 0 ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />) : respuestas.map((r, idx) => (
                    <TableRow key={idx} style={{ animationDelay: `${idx * 60}ms` }} className="animate-in fade-in duration-300">
                      <TableCell className="font-mono">{r.nro_factura}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-1 rounded text-xs font-bold ${r.estado_erp === "CONTABILIZADO" ? "bg-green-100 text-green-700" : r.estado_erp === "REVISION_ERP" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>{r.estado_erp}</span>
                      </TableCell>
                      <TableCell className="text-gray-500">{r.fecha_respuesta}</TableCell>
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
                  {control.length === 0 ? Array.from({ length: 3 }).map((_, i) => <SkeletonRow key={i} />) : control.map((c, idx) => (
                    <TableRow key={c.id} style={{ animationDelay: `${idx * 60}ms` }} className="animate-in fade-in duration-300">
                      <TableCell className="font-mono text-gray-400">#{c.id}</TableCell>
                      <TableCell>{c.fecha_ejecucion}</TableCell>
                      <TableCell>
                        <span className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-bold w-fit ${c.estado === "EXITOSO" ? "bg-green-100 text-green-700" : c.estado === "FALLIDO" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                          {c.estado === "EXITOSO" && <CheckCircle2 className="w-3 h-3" />}
                          {c.estado === "FALLIDO" && <XCircle className="w-3 h-3" />}
                          {c.estado === "CON_ERRORES" && <AlertCircle className="w-3 h-3" />}
                          {c.estado}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.registros_procesados}</TableCell>
                      <TableCell className="text-right tabular-nums text-gray-500">{c.duracion_ms} ms</TableCell>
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
                    : lineas.map((l, idx) => (
                      <TableRow key={l.nro_linea} style={{ animationDelay: `${idx * 80}ms` }} className="animate-in fade-in duration-300">
                        <TableCell className="text-gray-400 font-mono">{l.nro_linea}</TableCell>
                        <TableCell>{l.descripcion}</TableCell>
                        <TableCell className="text-right font-bold tabular-nums">${fmt(l.monto_linea)}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>
            {lineas.length > 0 && (
              <div className="flex justify-between items-center pt-2 border-t text-sm font-bold">
                <span>Total</span>
                <span className="text-red-600 text-base">${fmt(lineas.reduce((s, l) => s + l.monto_linea, 0))}</span>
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
          <Card key={i} style={{ animationDelay: `${i * 80}ms` }} className={`animate-in fade-in zoom-in-95 duration-500 border ${c.border} hover:shadow-lg transition-all duration-300 hover:-translate-y-1 cursor-default`}>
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