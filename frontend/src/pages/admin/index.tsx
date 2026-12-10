/**
 * /admin — Panel de gestion de rendiciones.
 * Lee /api/{facturas,errores,respuestas,control}; los datos los publica el ETL
 * (etl/src/panel_db.py) con el resultado real de la validacion.
 *
 * - El estado de la vista (pestana, filtros, orden, pagina, documento abierto)
 *   vive en la URL: se puede compartir un enlace y recargar sin perderlo.
 * - Tarjetas y graficos filtran la tabla; los filtros se combinan.
 * - Teclado: Ctrl+K paleta, / buscar, j/k o flechas, Enter, ←/→, 1-4, r, x, ?.
 * - Actualizacion automatica opcional (30 s) que resalta lo que cambio.
 * - Resumen ejecutivo (montos, tasa de envio al ERP, ultima corrida) y menu
 *   Exportar: CSV de documentos, CSV de hallazgos e informe PDF, siempre con
 *   los filtros que se estan viendo.
 */
import { GetStaticProps } from "next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  AlertTriangle, BarChart3, BookOpen, CheckCircle2, Clock, Command, Download, FileText, FilterX,
  Keyboard, ListChecks, RefreshCw, Search, Send, Timer, X, XCircle,
} from "lucide-react";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Indicadores, { FiltroTarjeta } from "@/components/panel/Indicadores";
import { DatoDia, DatoRegla, DatoRendidor, GraficoEstados, GraficoEvolucion, GraficoReglas, GraficoRendidores } from "@/components/panel/Graficos";
import ResumenEjecutivo from "@/components/panel/ResumenEjecutivo";
import RecibidasPortal from "@/components/panel/RecibidasPortal";
import MenuExportar from "@/components/panel/MenuExportar";
import DetalleFactura from "@/components/panel/DetalleFactura";
import LineaTiempoETL from "@/components/panel/LineaTiempoETL";
import TablaDocumentos, { ColumnaOrden, Direccion } from "@/components/panel/TablaDocumentos";
import PaletaComandos, { AyudaAtajos, Comando, Kbd } from "@/components/panel/PaletaComandos";
import { TablaErrores, TablaRespuestas } from "@/components/panel/TablasSecundarias";
import { Cargando, ErrorCarga, SinDatos } from "@/components/panel/Estados";
import { ControlETL, ETIQUETA_ESTADO, EstadoFactura, Factura, RespuestaERP } from "@/components/panel/tipos";
import { DatosExportacion, exportarCsvDocumentos, resumir } from "@/lib/exportar";
import { useDatosPanel } from "@/hooks/useDatosPanel";
import { useEstadoUrl } from "@/hooks/useEstadoUrl";
import { Hallazgo, interpretarMotivo, REGLAS, reglaPorId, URL_POLITICA } from "@/lib/reglas";
import { leerPolitica } from "@/lib/politica";
import { pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";

type Pestana = "documentos" | "errores" | "respuestas" | "control";
const PESTANAS: { id: Pestana; nombre: string }[] = [
  { id: "documentos", nombre: "Documentos" },
  { id: "errores", nombre: "Errores" },
  { id: "respuestas", nombre: "Respuestas del ERP" },
  { id: "control", nombre: "Control ETL" },
];

const URL_POR_DEFECTO = {
  tab: "documentos",
  q: "",
  estado: "",
  regla: "",
  erp: "",
  desde: "",
  hasta: "",
  orden: "fecha",
  dir: "desc",
  pag: "1",
  por: "15",
  doc: "",
};

interface SeccionIndice { id: string; numero: string; titulo: string }

// Las secciones de la politica alimentan la paleta de comandos.
export const getStaticProps: GetStaticProps<{ secciones: SeccionIndice[] }> = async () => ({
  props: {
    secciones: leerPolitica("politica-rendicion-gastos.md").secciones.map(({ id, numero, titulo }) => ({ id, numero, titulo })),
  },
});

const diaDe = (iso: string) => iso.slice(0, 10);
const ORDEN_ESTADO: Record<EstadoFactura, number> = { RECHAZADO: 0, PENDIENTE: 1, APROBADO: 2 };

const escribiendo = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  return (
    !!e &&
    (e.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(e.tagName) ||
      e.getAttribute("role") === "combobox" ||
      // menus desplegables abiertos (Select de Radix): sus teclas son suyas
      !!e.closest?.("[role=listbox], [role=menu]"))
  );
};

const leerPreferencia = (clave: string, defecto: boolean) => {
  try {
    const v = localStorage.getItem(clave);
    return v === null ? defecto : v === "1";
  } catch {
    return defecto;
  }
};
const guardarPreferencia = (clave: string, v: boolean) => {
  try { localStorage.setItem(clave, v ? "1" : "0"); } catch { /* sin almacenamiento */ }
};

export default function PanelRendiciones({ secciones }: { secciones: SeccionIndice[] }) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const esAdmin = (session?.user as { role?: string } | undefined)?.role === "admin";

  const datos = useDatosPanel();
  const { facturas, errores, respuestas, control } = datos;
  const [url, setUrl, urlLista] = useEstadoUrl(URL_POR_DEFECTO);

  const pestana = (PESTANAS.some((p) => p.id === url.tab) ? url.tab : "documentos") as Pestana;
  const estado = (["APROBADO", "PENDIENTE", "RECHAZADO"].includes(url.estado ?? "") ? url.estado : null) as EstadoFactura | null;
  const regla = url.regla || null;
  const erp = url.erp === "CON" || url.erp === "SIN" ? url.erp : null;
  const orden = url.orden as ColumnaOrden;
  const direccion = (url.dir === "desc" ? "desc" : "asc") as Direccion;
  const porPagina = Math.max(5, Number(url.por) || 15);
  const detalle = url.doc || null;

  // ── Estado local de la vista ───────────────────────────────────────────────
  const [texto, setTexto] = useState("");
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [activo, setActivo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [paleta, setPaleta] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const [medida, setMedida] = useState<"cantidad" | "monto">("cantidad");
  const [autoActualizar, setAutoActualizar] = useState(false);
  const [mostrarGraficos, setMostrarGraficos] = useState(true);
  const [destacados, setDestacados] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);
  const buscador = useRef<HTMLInputElement>(null);
  const tablaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAutoActualizar(leerPreferencia("panel.auto", false));
    setMostrarGraficos(leerPreferencia("panel.graficos", true));
  }, []);

  // Busqueda: el campo responde al instante y la URL se actualiza con pausa
  useEffect(() => { if (urlLista) setTexto(url.q ?? ""); }, [urlLista]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setTimeout(() => { if ((url.q ?? "") !== texto) setUrl({ q: texto, pag: "1" }); }, 250);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Carga y actualizacion ──────────────────────────────────────────────────
  const actualizar = useCallback(
    async (automatico = false) => {
      const cambios = await datos.cargarTodo(true);
      setVersion((v) => v + 1);
      if (!cambios) return;
      const n = cambios.nuevos.length + cambios.cambiados.length;
      if (n > 0) {
        setDestacados(new Set([...cambios.nuevos, ...cambios.cambiados]));
        setTimeout(() => setDestacados(new Set()), 4000);
        toast.info(`${n} documento(s) ${cambios.nuevos.length ? "nuevos o " : ""}actualizados`, {
          description: [...cambios.nuevos, ...cambios.cambiados].slice(0, 6).join(", "),
        });
      } else if (!automatico) {
        toast.success("Datos al día", { description: "No hubo cambios desde la última carga." });
      }
    },
    [datos.cargarTodo], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (status === "authenticated") datos.cargarTodo();
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!autoActualizar || status !== "authenticated") return;
    const id = setInterval(() => { if (document.visibilityState === "visible") actualizar(true); }, 30_000);
    return () => clearInterval(id);
  }, [autoActualizar, status, actualizar]);

  // ── Datos derivados ────────────────────────────────────────────────────────
  // Memorizado: un [] nuevo en cada render recalcularia todo lo derivado
  const listaFacturas: Factura[] = useMemo(() => (facturas.estado === "listo" ? facturas.datos : []), [facturas]);

  const hallazgosPorDoc = useMemo(() => {
    const m = new Map<string, Hallazgo[]>();
    if (errores.estado === "listo")
      for (const e of errores.datos) m.set(e.nroFactura, [...(m.get(e.nroFactura) ?? []), interpretarMotivo(e.motivo)]);
    return m;
  }, [errores]);

  const erpPorDoc = useMemo(() => {
    const m = new Map<string, RespuestaERP>();
    if (respuestas.estado === "listo")
      for (const r of respuestas.datos) if (!m.has(r.nroFactura)) m.set(r.nroFactura, r); // vienen de la mas reciente
    return m;
  }, [respuestas]);

  const conteoEstados = useMemo(() => {
    const c: Record<EstadoFactura, number> = { APROBADO: 0, PENDIENTE: 0, RECHAZADO: 0 };
    for (const f of listaFacturas) c[f.estadoFlexfield]++;
    return c;
  }, [listaFacturas]);

  const datosReglas: DatoRegla[] = useMemo(() => {
    const acc = new Map<string, DatoRegla & { docs: Set<string> }>();
    for (const [nro, hs] of hallazgosPorDoc)
      for (const h of hs) {
        const d = acc.get(h.regla.id) ?? { id: h.regla.id, nombre: h.regla.nombre, errores: 0, advertencias: 0, documentos: 0, docs: new Set<string>() };
        if (h.nivel === "ERROR") d.errores++; else d.advertencias++;
        d.docs.add(nro);
        acc.set(h.regla.id, d);
      }
    return [...acc.values()]
      .map(({ docs, ...d }) => ({ ...d, documentos: docs.size }))
      .sort((a, b) => b.errores + b.advertencias - (a.errores + a.advertencias));
  }, [hallazgosPorDoc]);

  const datosDias: DatoDia[] = useMemo(() => {
    const m = new Map<string, DatoDia>();
    for (const f of listaFacturas) {
      const dia = diaDe(f.fechaFactura);
      const d = m.get(dia) ?? { dia, etiqueta: `${dia.slice(8, 10)}-${dia.slice(5, 7)}`, APROBADO: 0, PENDIENTE: 0, RECHAZADO: 0 };
      d[f.estadoFlexfield] += medida === "monto" ? f.importeFactura : 1;
      m.set(dia, d);
    }
    return [...m.values()].sort((a, b) => a.dia.localeCompare(b.dia));
  }, [listaFacturas, medida]);

  const rangoIndices: [number, number] | null = useMemo(() => {
    if (!url.desde && !url.hasta) return null;
    const i = datosDias.findIndex((d) => d.dia >= (url.desde || ""));
    let f = -1;
    datosDias.forEach((d, k) => { if (!url.hasta || d.dia <= url.hasta) f = k; });
    return i === -1 || f === -1 ? null : [i, f];
  }, [datosDias, url.desde, url.hasta]);

  const resumen = useMemo(() => resumir(listaFacturas, erpPorDoc), [listaFacturas, erpPorDoc]);
  const conErp = resumen.conErp;

  // Ranking: los 10 rendidores con mas monto, separado por estado
  const datosRendidores: DatoRendidor[] = useMemo(() => {
    const m = new Map<string, DatoRendidor>();
    for (const f of listaFacturas) {
      const d = m.get(f.nombreProveedor) ?? { nombre: f.nombreProveedor, APROBADO: 0, PENDIENTE: 0, RECHAZADO: 0, total: 0, documentos: 0 };
      d[f.estadoFlexfield] += f.importeFactura;
      d.total += f.importeFactura;
      d.documentos++;
      m.set(f.nombreProveedor, d);
    }
    return [...m.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  }, [listaFacturas]);

  const ultimaCorrida: ControlETL | null = useMemo(() => {
    if (control.estado !== "listo" || control.datos.length === 0) return null;
    return control.datos.reduce((a, b) => (a.fechaEjecucion > b.fechaEjecucion ? a : b));
  }, [control]);

  const filtradas = useMemo(() => {
    const q = (url.q ?? "").trim().toLowerCase();
    const lista = listaFacturas.filter((f) => {
      if (q && !f.nroFactura.toLowerCase().includes(q) && !f.nombreProveedor.toLowerCase().includes(q)) return false;
      if (estado && f.estadoFlexfield !== estado) return false;
      if (regla && !(hallazgosPorDoc.get(f.nroFactura) ?? []).some((h) => h.regla.id === regla)) return false;
      if (erp === "CON" && !erpPorDoc.has(f.nroFactura)) return false;
      if (erp === "SIN" && erpPorDoc.has(f.nroFactura)) return false;
      const dia = diaDe(f.fechaFactura);
      if (url.desde && dia < url.desde) return false;
      if (url.hasta && dia > url.hasta) return false;
      return true;
    });
    const s = direccion === "asc" ? 1 : -1;
    const nHall = (f: Factura) => hallazgosPorDoc.get(f.nroFactura)?.length ?? 0;
    const cmp: Record<ColumnaOrden, (a: Factura, b: Factura) => number> = {
      nro: (a, b) => a.nroFactura.localeCompare(b.nroFactura, "es", { numeric: true }),
      rendidor: (a, b) => a.nombreProveedor.localeCompare(b.nombreProveedor, "es"),
      fecha: (a, b) => a.fechaFactura.localeCompare(b.fechaFactura),
      importe: (a, b) => a.importeFactura - b.importeFactura,
      estado: (a, b) => ORDEN_ESTADO[a.estadoFlexfield] - ORDEN_ESTADO[b.estadoFlexfield],
      hallazgos: (a, b) => nHall(a) - nHall(b),
    };
    const c = cmp[orden] ?? cmp.nro;
    return [...lista].sort((a, b) => c(a, b) * s || cmp.nro(a, b));
  }, [listaFacturas, url.q, url.desde, url.hasta, estado, regla, erp, orden, direccion, hallazgosPorDoc, erpPorDoc]);

  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const pagina = Math.min(Math.max(1, Number(url.pag) || 1), paginas);
  const filasPagina = filtradas.slice((pagina - 1) * porPagina, pagina * porPagina);

  // La seleccion solo conserva documentos visibles con los filtros actuales
  useEffect(() => {
    setSeleccion((s) => {
      const visibles = s.filter((n) => filtradas.some((f) => f.nroFactura === n));
      return visibles.length === s.length ? s : visibles; // mismo arreglo si no cambio
    });
  }, [filtradas]);

  const hayFiltros = Boolean(url.q || estado || regla || erp || url.desde || url.hasta);
  const limpiarFiltros = useCallback(() => {
    setTexto("");
    setUrl({ q: "", estado: "", regla: "", erp: "", desde: "", hasta: "", pag: "1" });
  }, [setUrl]);

  const irATabla = () => requestAnimationFrame(() => tablaRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  const filtrar = (cambios: Partial<typeof URL_POR_DEFECTO>, desplazar = true) => {
    setUrl({ ...cambios, pag: "1", tab: "documentos" });
    if (desplazar) irATabla();
  };

  const tarjetaActiva: FiltroTarjeta | null = erp === "CON" ? "CON_ERP" : estado ?? (hayFiltros ? null : "TODOS");
  const elegirTarjeta = (t: FiltroTarjeta) => {
    if (t === "TODOS") { limpiarFiltros(); irATabla(); }
    else if (t === "CON_ERP") filtrar({ erp: erp === "CON" ? "" : "CON" });
    else filtrar({ estado: estado === t ? "" : t });
  };

  // ── Detalle y navegacion ───────────────────────────────────────────────────
  const abrir = useCallback((nro: string | null) => setUrl({ doc: nro ?? "" }), [setUrl]);
  const indiceDetalle = detalle ? filtradas.findIndex((f) => f.nroFactura === detalle) : -1;

  const mover = useCallback(
    (paso: number) => {
      if (filtradas.length === 0) return;
      const base = detalle ?? activo;
      const i = base ? filtradas.findIndex((f) => f.nroFactura === base) : -1;
      const j = Math.min(Math.max(i === -1 ? 0 : i + paso, 0), filtradas.length - 1);
      const nro = filtradas[j].nroFactura;
      setActivo(nro);
      const pag = Math.floor(j / porPagina) + 1;
      setUrl({ ...(pag !== pagina ? { pag: String(pag) } : {}), ...(detalle ? { doc: nro } : {}) });
    },
    [filtradas, detalle, activo, porPagina, pagina, setUrl],
  );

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
      await datos.recargar.facturas();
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

  // Lo que se exporta: los documentos filtrados y una descripcion de cada filtro
  const datosExportacion = useCallback((): DatosExportacion => {
    const filtros: string[] = [];
    if (estado) filtros.push(`Estado: ${ETIQUETA_ESTADO[estado]}`);
    if (regla) filtros.push(`Regla: ${reglaPorId(regla).nombre}`);
    if (erp) filtros.push(erp === "CON" ? "Con respuesta del ERP" : "Sin respuesta del ERP");
    if (url.desde || url.hasta) {
      const f = (d?: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("es-CL") : "…");
      filtros.push(`Fechas: ${f(url.desde)} – ${f(url.hasta)}`);
    }
    if (url.q) filtros.push(`Búsqueda: «${url.q}»`);
    return {
      documentos: filtradas, totalSinFiltros: listaFacturas.length, hallazgos: hallazgosPorDoc, erp: erpPorDoc,
      filtros, usuario: session?.user?.name ?? session?.user?.email ?? "Usuario del panel", ultimaCorrida,
    };
  }, [filtradas, listaFacturas.length, hallazgosPorDoc, erpPorDoc, estado, regla, erp, url.desde, url.hasta, url.q, session, ultimaCorrida]);

  const exportarCSV = useCallback(() => {
    if (filtradas.length === 0) return toast.warning("No hay documentos para exportar con estos filtros");
    toast.success(`CSV exportado con ${exportarCsvDocumentos(datosExportacion())} documento(s)`);
  }, [filtradas.length, datosExportacion]);

  const alternarAuto = useCallback(() => {
    setAutoActualizar((v) => {
      guardarPreferencia("panel.auto", !v);
      toast(!v ? "Actualización automática activada (cada 30 s)" : "Actualización automática desactivada");
      return !v;
    });
  }, []);
  const alternarGraficos = useCallback(() => {
    setMostrarGraficos((v) => { guardarPreferencia("panel.graficos", !v); return !v; });
  }, []);

  // ── Teclado ────────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaleta((p) => !p); return; }
      if (paleta || ayuda || e.ctrlKey || e.metaKey || e.altKey || escribiendo(e.target)) return;
      const k = e.key;
      // en un grafico, las flechas son de recharts (navegacion accesible)
      const enGrafico = (e.target as HTMLElement | null)?.closest?.(".recharts-wrapper");
      if (enGrafico && k.startsWith("Arrow")) return;
      if (k === "/") { e.preventDefault(); setUrl({ tab: "documentos" }); setTimeout(() => buscador.current?.focus(), 0); }
      else if (k === "?") { e.preventDefault(); setAyuda(true); }
      else if (k >= "1" && k <= "4") setUrl({ tab: PESTANAS[Number(k) - 1].id });
      else if (k === "r") actualizar();
      else if (k === "x") limpiarFiltros();
      else if (pestana === "documentos" || detalle) {
        if (k === "j" || k === "ArrowDown" || (detalle && k === "ArrowRight")) { e.preventDefault(); mover(1); }
        else if (k === "k" || k === "ArrowUp" || (detalle && k === "ArrowLeft")) { e.preventDefault(); mover(-1); }
        else if (k === "Enter" && activo && !detalle) { e.preventDefault(); abrir(activo); }
      }
    };
    // Fase de captura: recharts detiene la propagacion de las teclas cuando un
    // grafico tiene el foco (despues de hacer clic en una barra).
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [paleta, ayuda, pestana, detalle, activo, mover, abrir, actualizar, limpiarFiltros, setUrl]);

  // ── Paleta de comandos ─────────────────────────────────────────────────────
  const comandos: Comando[] = useMemo(() => {
    const c: Comando[] = [
      ...PESTANAS.map((p, i) => ({ id: `tab-${p.id}`, grupo: "Ir a", titulo: p.nombre, detalle: `Pestaña ${i + 1}`, icono: <ListChecks className="h-4 w-4" />, accion: () => setUrl({ tab: p.id }) })),
      { id: "politica", grupo: "Ir a", titulo: "Política de rendición de gastos", icono: <BookOpen className="h-4 w-4" />, accion: () => router.push(URL_POLITICA) },
      ...(["RECHAZADO", "PENDIENTE", "APROBADO"] as EstadoFactura[]).map((e) => ({
        id: `estado-${e}`, grupo: "Filtrar", titulo: `Documentos ${ETIQUETA_ESTADO[e].toLowerCase()}s`, detalle: `${conteoEstados[e]} documento(s)`,
        icono: e === "APROBADO" ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : e === "PENDIENTE" ? <Clock className="h-4 w-4 text-amber-600" /> : <XCircle className="h-4 w-4 text-red-600" />,
        accion: () => filtrar({ estado: e }),
      })),
      ...REGLAS.map((r) => ({ id: `regla-${r.id}`, grupo: "Filtrar", titulo: `Con hallazgos de «${r.nombre}»`, icono: <AlertTriangle className="h-4 w-4" />, palabras: "regla error advertencia", accion: () => filtrar({ regla: r.id }) })),
      { id: "erp-con", grupo: "Filtrar", titulo: "Con respuesta del ERP", icono: <Send className="h-4 w-4" />, accion: () => filtrar({ erp: "CON" }) },
      { id: "erp-sin", grupo: "Filtrar", titulo: "Sin respuesta del ERP", icono: <Send className="h-4 w-4" />, accion: () => filtrar({ erp: "SIN" }) },
      { id: "limpiar", grupo: "Acciones", titulo: "Limpiar filtros", detalle: "x", icono: <FilterX className="h-4 w-4" />, accion: limpiarFiltros },
      { id: "actualizar", grupo: "Acciones", titulo: "Actualizar datos", detalle: "r", icono: <RefreshCw className="h-4 w-4" />, accion: () => actualizar() },
      { id: "auto", grupo: "Acciones", titulo: autoActualizar ? "Desactivar actualización automática" : "Activar actualización automática (30 s)", icono: <Timer className="h-4 w-4" />, accion: alternarAuto },
      { id: "graficos", grupo: "Acciones", titulo: mostrarGraficos ? "Ocultar gráficos" : "Mostrar gráficos", icono: <BarChart3 className="h-4 w-4" />, accion: alternarGraficos },
      { id: "csv", grupo: "Acciones", titulo: "Exportar documentos filtrados a CSV", icono: <Download className="h-4 w-4" />, accion: exportarCSV },
      { id: "atajos", grupo: "Acciones", titulo: "Ver atajos de teclado", detalle: "?", icono: <Keyboard className="h-4 w-4" />, accion: () => setAyuda(true) },
      ...secciones.map((s) => ({ id: `pol-${s.id}`, grupo: "Política", titulo: `${s.numero}. ${s.titulo}`, icono: <BookOpen className="h-4 w-4" />, accion: () => router.push(`${URL_POLITICA}#${s.id}`) })),
      ...listaFacturas.map((f) => ({
        id: `doc-${f.nroFactura}`, grupo: "Documentos", titulo: f.nroFactura,
        detalle: `${f.nombreProveedor} · ${ETIQUETA_ESTADO[f.estadoFlexfield]} · ${pesos(f.importeFactura)}`,
        icono: <FileText className="h-4 w-4" />, accion: () => { setActivo(f.nroFactura); abrir(f.nroFactura); },
      })),
    ];
    return c;
  }, [listaFacturas, conteoEstados, secciones, autoActualizar, mostrarGraficos, router, setUrl, limpiarFiltros, actualizar, alternarAuto, alternarGraficos, exportarCSV, abrir]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Render ─────────────────────────────────────────────────────────────────
  const cuenta = (c: typeof facturas | typeof errores | typeof respuestas | typeof control) =>
    c.estado === "listo" ? c.datos.length : undefined;
  const cargandoDocs = facturas.estado === "cargando";

  if (status === "loading") {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">Cargando sesión…</div>;
  }

  return (
    <AdminLayout
      title="Rendiciones"
      subtitle="Resultados de la validación del ETL y respuestas del ERP (datos ficticios)"
      actions={
        <>
          <button
            onClick={() => setPaleta(true)}
            className="hidden items-center gap-2 rounded-lg border bg-slate-50 px-3 py-1.5 text-xs text-slate-500 transition-colors hover:bg-white hover:text-slate-800 lg:flex"
          >
            <Command className="h-3.5 w-3.5" /> Buscar o ejecutar… <Kbd>Ctrl</Kbd><Kbd>K</Kbd>
          </button>
          <button
            onClick={alternarAuto}
            role="switch"
            aria-checked={autoActualizar}
            title="Actualizar automáticamente cada 30 segundos"
            className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors", autoActualizar ? "border-green-200 bg-green-50 text-green-700" : "text-slate-500 hover:text-slate-800")}
          >
            <span className={cn("h-2 w-2 rounded-full", autoActualizar ? "animate-pulse bg-green-500" : "bg-slate-300")} />
            Auto
          </button>
          <MenuExportar datos={datosExportacion} />
          <Button className="con-brillo fondo-marca gap-2 text-white shadow-md shadow-red-200 hover:shadow-lg" disabled={datos.recargando || cargandoDocs} onClick={() => actualizar()} title="Actualizar (r)">
            <RefreshCw className={cn("h-4 w-4", (datos.recargando || cargandoDocs) && "animate-spin")} /> Actualizar
          </Button>
        </>
      }
    >
      {/* Pestanas */}
      <div className="mb-4 flex items-end justify-between gap-3 border-b">
        <nav className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Vistas del panel">
          {PESTANAS.map((p, i) => {
            const n = cuenta([facturas, errores, respuestas, control][i]);
            return (
              <button
                key={p.id}
                role="tab"
                aria-selected={pestana === p.id}
                onClick={() => setUrl({ tab: p.id })}
                title={`${p.nombre} (${i + 1})`}
                className={cn(
                  "-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 pb-2.5 pt-1 text-xs font-bold uppercase tracking-widest transition-colors",
                  pestana === p.id ? "border-marca text-marca" : "border-transparent text-slate-400 hover:border-slate-300 hover:text-slate-600",
                )}
              >
                {p.nombre}
                {n !== undefined && (
                  <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] tabular-nums", pestana === p.id ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-500")}>{n}</span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="hidden items-center gap-3 pb-2 text-[11px] text-slate-400 xl:flex">
          {datos.actualizado && <span>Actualizado {datos.actualizado.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
          <button onClick={() => setAyuda(true)} className="flex items-center gap-1 hover:text-slate-700"><Keyboard className="h-3.5 w-3.5" /> Atajos <Kbd>?</Kbd></button>
        </div>
      </div>

      {pestana === "documentos" && (
        <div className="space-y-4">
          {facturas.estado === "error" ? (
            <div className="tarjeta overflow-hidden"><ErrorCarga mensaje={facturas.mensaje} onReintentar={() => datos.cargarTodo()} /></div>
          ) : (
            <>
              <RecibidasPortal version={version} />

              <ResumenEjecutivo
                cargando={cargandoDocs}
                total={resumen.total}
                monto={resumen.monto}
                enviado={resumen.enviado}
                retenido={resumen.montos.RECHAZADO}
                conteo={resumen.conteo}
                documentosConHallazgos={hallazgosPorDoc.size}
                ultimaCorrida={ultimaCorrida}
                onFiltrar={(e) => filtrar({ estado: e ?? "" })}
              />

              <Indicadores
                cargando={cargandoDocs}
                total={resumen.total}
                monto={resumen.monto}
                aprobados={conteoEstados.APROBADO}
                pendientes={conteoEstados.PENDIENTE}
                rechazados={conteoEstados.RECHAZADO}
                conErp={conErp}
                montos={resumen.montos}
                montoErp={resumen.montoErp}
                activo={tarjetaActiva}
                onElegir={elegirTarjeta}
              />

              <div className="flex justify-end">
                <button onClick={alternarGraficos} className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800" aria-expanded={mostrarGraficos}>
                  <BarChart3 className="h-3.5 w-3.5" /> {mostrarGraficos ? "Ocultar gráficos" : "Mostrar gráficos"}
                </button>
              </div>

              {mostrarGraficos && (
                <div className="space-y-4">
                  <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                    <GraficoEstados conteo={conteoEstados} montos={resumen.montos} cargando={cargandoDocs} activo={estado} onElegir={(e) => filtrar({ estado: estado === e ? "" : e })} />
                    <GraficoEvolucion
                      datos={datosDias}
                      cargando={cargandoDocs}
                      medida={medida}
                      onMedida={setMedida}
                      rango={rangoIndices}
                      onRango={(r) => {
                        const desde = r ? datosDias[r[0]].dia : "";
                        const hasta = r ? datosDias[r[1]].dia : "";
                        // el selector avisa tambien al dibujarse: solo se filtra si el rango cambio
                        if (desde !== (url.desde ?? "") || hasta !== (url.hasta ?? "")) filtrar({ desde, hasta }, false);
                      }}
                    />
                  </div>
                  <div className="grid gap-4 xl:grid-cols-2">
                    {errores.estado === "error" ? (
                      <div className="tarjeta"><ErrorCarga mensaje={errores.mensaje} onReintentar={datos.recargar.errores} /></div>
                    ) : (
                      <GraficoReglas datos={datosReglas} altoMin={datosRendidores.length * 34 + 56} cargando={errores.estado === "cargando"} activo={regla} onElegir={(id) => filtrar({ regla: regla === id ? "" : id })} />
                    )}
                    <GraficoRendidores
                      datos={datosRendidores}
                      cargando={cargandoDocs}
                      activo={datosRendidores.some((d) => d.nombre === url.q) ? url.q : null}
                      onElegir={(nombre) => {
                        const nuevo = url.q === nombre ? "" : nombre;
                        setTexto(nuevo);
                        filtrar({ q: nuevo });
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Tabla con barra de filtros */}
              <div ref={tablaRef} className="tarjeta scroll-mt-4 overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b p-3">
                  <div className="relative min-w-[220px] flex-1 lg:max-w-xs">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      ref={buscador}
                      value={texto}
                      onChange={(e) => setTexto(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Escape") { setTexto(""); (e.target as HTMLInputElement).blur(); } }}
                      placeholder="N.º de documento o rendidor…"
                      className="h-9 pl-9 pr-8"
                      aria-label="Buscar por número de documento o rendidor"
                    />
                    {texto ? (
                      <button onClick={() => setTexto("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700" aria-label="Limpiar búsqueda"><X className="h-3.5 w-3.5" /></button>
                    ) : (
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"><Kbd>/</Kbd></span>
                    )}
                  </div>
                  <Select value={estado ?? "TODOS"} onValueChange={(v) => filtrar({ estado: v === "TODOS" ? "" : v }, false)}>
                    <SelectTrigger className="h-9 w-[170px]" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Todos los estados</SelectItem>
                      <SelectItem value="APROBADO">Aprobado</SelectItem>
                      <SelectItem value="PENDIENTE">Pendiente</SelectItem>
                      <SelectItem value="RECHAZADO">Rechazado</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={regla ?? "TODAS"} onValueChange={(v) => filtrar({ regla: v === "TODAS" ? "" : v }, false)}>
                    <SelectTrigger className="h-9 w-[190px]" aria-label="Filtrar por regla"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODAS">Todas las reglas</SelectItem>
                      {REGLAS.map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={erp ?? "TODOS"} onValueChange={(v) => filtrar({ erp: v === "TODOS" ? "" : v }, false)}>
                    <SelectTrigger className="h-9 w-[180px]" aria-label="Filtrar por respuesta del ERP"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TODOS">Con y sin ERP</SelectItem>
                      <SelectItem value="CON">Con respuesta del ERP</SelectItem>
                      <SelectItem value="SIN">Sin respuesta del ERP</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="ml-auto flex items-center gap-2">
                    {hayFiltros && (
                      <Button variant="ghost" size="sm" className="gap-1.5 text-slate-500" onClick={limpiarFiltros} title="Limpiar filtros (x)">
                        <FilterX className="h-4 w-4" /> Limpiar
                      </Button>
                    )}
                    <MenuExportar datos={datosExportacion} className="h-8 text-xs" />
                  </div>
                </div>

                {(hayFiltros || (esAdmin && seleccion.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 px-3 py-2">
                    {estado && <Chip onQuitar={() => filtrar({ estado: "" }, false)}>Estado: {ETIQUETA_ESTADO[estado]}</Chip>}
                    {regla && <Chip onQuitar={() => filtrar({ regla: "" }, false)}>Regla: {reglaPorId(regla).nombre}</Chip>}
                    {erp && <Chip onQuitar={() => filtrar({ erp: "" }, false)}>{erp === "CON" ? "Con respuesta del ERP" : "Sin respuesta del ERP"}</Chip>}
                    {(url.desde || url.hasta) && (
                      <Chip onQuitar={() => filtrar({ desde: "", hasta: "" }, false)}>
                        Fechas: {url.desde ? new Date(`${url.desde}T12:00:00`).toLocaleDateString("es-CL") : "…"} – {url.hasta ? new Date(`${url.hasta}T12:00:00`).toLocaleDateString("es-CL") : "…"}
                      </Chip>
                    )}
                    {url.q && <Chip onQuitar={() => setTexto("")}>Búsqueda: «{url.q}»</Chip>}
                    {esAdmin && seleccion.length > 0 && (
                      <div className="ml-auto flex items-center gap-2 animate-in slide-in-from-right-2 fade-in">
                        <span className="text-xs text-slate-500">{seleccion.length} seleccionado(s)</span>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSeleccion([])}>Quitar selección</Button>
                        <Button size="sm" className="h-7 gap-1 bg-green-600 text-white hover:bg-green-700" disabled={guardando} onClick={() => procesarSeleccion("APROBADO")}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar
                        </Button>
                        <Button size="sm" variant="destructive" className="h-7 gap-1" disabled={guardando} onClick={() => procesarSeleccion("RECHAZADO")}>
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
                  <TablaDocumentos
                    filas={filasPagina}
                    totalFiltradas={filtradas.length}
                    pagina={pagina}
                    paginas={paginas}
                    porPagina={porPagina}
                    onPagina={(p) => setUrl({ pag: String(p) })}
                    onPorPagina={(n) => setUrl({ por: String(n), pag: "1" })}
                    orden={orden}
                    direccion={direccion}
                    onOrden={(c) => setUrl((u) => ({ orden: c, dir: u.orden === c && u.dir !== "desc" ? "desc" : "asc", pag: "1" }))}
                    hallazgosPorDoc={hallazgosPorDoc}
                    erpPorDoc={erpPorDoc}
                    esAdmin={esAdmin}
                    seleccion={seleccion}
                    onSeleccion={setSeleccion}
                    activo={activo}
                    abierto={detalle}
                    onActivo={setActivo}
                    onAbrir={abrir}
                    destacados={destacados}
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}

      {pestana === "errores" && (
        <div className="tarjeta overflow-hidden">
          <TablaErrores carga={errores} onReintentar={datos.recargar.errores} onVer={(n) => abrir(n)} />
        </div>
      )}
      {pestana === "respuestas" && (
        <div className="tarjeta overflow-hidden">
          <TablaRespuestas carga={respuestas} onReintentar={datos.recargar.respuestas} onVer={(n) => abrir(n)} />
        </div>
      )}
      {pestana === "control" && (
        <div className="tarjeta overflow-hidden">
          <LineaTiempoETL carga={control} onReintentar={datos.recargar.control} />
        </div>
      )}

      <DetalleFactura
        nro={detalle}
        onCerrar={() => abrir(null)}
        puedeEditar={esAdmin}
        onCambiarEstado={cambiarEstado}
        posicion={indiceDetalle >= 0 ? { indice: indiceDetalle, total: filtradas.length } : null}
        onAnterior={() => mover(-1)}
        onSiguiente={() => mover(1)}
        version={version}
      />
      <PaletaComandos abierta={paleta} onCerrar={() => setPaleta(false)} comandos={comandos} />
      <AyudaAtajos abierta={ayuda} onCerrar={() => setAyuda(false)} />
    </AdminLayout>
  );
}

function Chip({ children, onQuitar }: { children: React.ReactNode; onQuitar: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-white py-0.5 pl-2.5 pr-1 text-xs text-slate-700 animate-in fade-in zoom-in-95">
      {children}
      <button onClick={onQuitar} className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Quitar filtro">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
