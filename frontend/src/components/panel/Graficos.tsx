// Graficos del panel (recharts). Al hacer clic en un segmento o barra se
// filtra la tabla de documentos.
//
// Estabilidad: las animaciones internas de recharts se desactivan. Si el
// contenedor cambiaba de ancho mientras animaban (por ejemplo, al aparecer la
// barra de desplazamiento cuando cargan los datos, o al abrir el menu), los
// graficos quedaban a medio dibujar. La entrada se anima con CSS sobre el
// contenedor, que no depende de las medidas. Las etiquetas del eje se dibujan
// en una sola linea y se recortan con "…" (antes recharts las partia en dos
// lineas segun la fuente que alcanzara a cargar y se montaban).
import {
  Bar, BarChart, Brush, CartesianGrid, Cell, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ReactElement, ReactNode, useMemo } from "react";
import { COLOR_ESTADO, ETIQUETA_ESTADO, EstadoFactura } from "./tipos";
import { Cargando, SinDatos } from "./Estados";
import { pesos, pesosCorto } from "@/lib/formato";
import { cn } from "@/lib/utils";

const ESTADOS: EstadoFactura[] = ["APROBADO", "PENDIENTE", "RECHAZADO"];
const COLOR_ERROR = "#d7001f";
const COLOR_AVISO = "#f59e0b";
const EJE = { fontSize: 11, fill: "#6b6b76" };

/** Contenedor que mide con una pequena pausa y parte con un tamano conocido. */
function Lienzo({ alto, children }: { alto: number; children: ReactElement }) {
  return (
    <div className="animate-in fade-in zoom-in-[0.98] duration-500" style={{ height: alto, minWidth: 0 }}>
      <ResponsiveContainer width="100%" height="100%" debounce={60} minWidth={0} initialDimension={{ width: 600, height: alto }}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/** Etiqueta de eje en una sola linea, recortada si no cabe. */
function EtiquetaEje({ x, y, payload, ancho = 140 }: { x?: number; y?: number; payload?: { value: string }; ancho?: number }) {
  const texto = String(payload?.value ?? "");
  const max = Math.floor(ancho / 6.6);
  const corto = texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fontSize={12} fill="#3f3f46">
      <title>{texto}</title>
      {corto}
    </text>
  );
}

function CajaTooltip({ titulo, filas }: { titulo: string; filas: { color: string; etiqueta: string; valor: string }[] }) {
  return (
    <div className="min-w-[170px] rounded-xl border bg-white/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 font-semibold text-neutral-900">{titulo}</p>
      {filas.map((f) => (
        <p key={f.etiqueta} className="flex items-center gap-2 text-neutral-600">
          <span className="h-2 w-2 rounded-full" style={{ background: f.color }} />
          <span className="flex-1">{f.etiqueta}</span>
          <span className="font-semibold tabular-nums text-neutral-900">{f.valor}</span>
        </p>
      ))}
    </div>
  );
}

// ── Distribucion por estado ──────────────────────────────────────────────────
export function GraficoEstados({
  conteo,
  montos,
  cargando,
  activo,
  onElegir,
}: {
  conteo: Record<EstadoFactura, number>;
  montos: Record<EstadoFactura, number>;
  cargando: boolean;
  activo: EstadoFactura | null;
  onElegir: (e: EstadoFactura) => void;
}) {
  const datos = useMemo(
    () => ESTADOS.map((e) => ({ estado: e, nombre: ETIQUETA_ESTADO[e], valor: conteo[e], monto: montos[e] })).filter((d) => d.valor > 0),
    [conteo, montos],
  );
  const total = datos.reduce((s, d) => s + d.valor, 0);
  const sel = datos.find((d) => d.estado === activo);

  return (
    <Tarjeta titulo="Distribución por estado" ayuda="Haz clic en un segmento o en la leyenda para filtrar la tabla.">
      {cargando ? (
        <Cargando filas={4} />
      ) : total === 0 ? (
        <SinDatos titulo="Sin documentos">Ejecuta el ETL para ver la distribución.</SinDatos>
      ) : (
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <div className="relative w-full max-w-[240px] flex-1">
            <Lienzo alto={220}>
              <PieChart>
                <Pie data={datos} dataKey="valor" nameKey="nombre" innerRadius="62%" outerRadius="92%" paddingAngle={2}
                  isAnimationActive={false} stroke="#fff" strokeWidth={3} onClick={(_, i) => onElegir(datos[i].estado)} className="cursor-pointer outline-none">
                  {datos.map((d) => (
                    <Cell key={d.estado} fill={COLOR_ESTADO[d.estado]} opacity={activo && activo !== d.estado ? 0.25 : 1} />
                  ))}
                </Pie>
                <Tooltip content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as (typeof datos)[number] | undefined;
                  return active && p ? (
                    <CajaTooltip titulo={p.nombre} filas={[
                      { color: COLOR_ESTADO[p.estado], etiqueta: "Documentos", valor: `${p.valor} (${Math.round((p.valor / total) * 100)}%)` },
                      { color: COLOR_ESTADO[p.estado], etiqueta: "Monto", valor: pesos(p.monto) },
                    ]} />
                  ) : null;
                }} />
              </PieChart>
            </Lienzo>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-3xl font-black tabular-nums text-neutral-900">{sel ? sel.valor : total}</span>
              <span className="text-[11px] text-neutral-400">{sel ? sel.nombre.toLowerCase() : "documentos"}</span>
            </div>
          </div>
          <ul className="w-full space-y-1.5 sm:w-48">
            {datos.map((d) => (
              <li key={d.estado}>
                <button onClick={() => onElegir(d.estado)} aria-pressed={activo === d.estado}
                  className={cn("w-full rounded-xl border px-3 py-2 text-left transition-all hover:-translate-y-px hover:shadow-sm",
                    activo === d.estado ? "border-transparent ring-2" : "border-neutral-200")}
                  style={activo === d.estado ? ({ "--tw-ring-color": COLOR_ESTADO[d.estado] } as React.CSSProperties) : undefined}>
                  <span className="flex items-center gap-2 text-xs">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR_ESTADO[d.estado] }} />
                    <span className="flex-1 font-semibold text-neutral-700">{d.nombre}</span>
                    <span className="tabular-nums text-neutral-900">{d.valor}</span>
                  </span>
                  <span className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-neutral-100">
                    <span className="h-full rounded-full transition-[width] duration-700" style={{ width: `${(d.valor / total) * 100}%`, background: COLOR_ESTADO[d.estado] }} />
                  </span>
                  <span className="mt-0.5 block text-right text-[10px] tabular-nums text-neutral-400">{pesos(d.monto)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Tarjeta>
  );
}

// ── Hallazgos por regla ──────────────────────────────────────────────────────
export interface DatoRegla {
  id: string;
  nombre: string;
  errores: number;
  advertencias: number;
  documentos: number;
}

export function GraficoReglas({
  datos,
  cargando,
  activo,
  onElegir,
  altoMin = 0,
}: {
  datos: DatoRegla[];
  cargando: boolean;
  activo: string | null;
  onElegir: (id: string) => void;
  /** Alto del grafico vecino, para que las dos tarjetas de la fila queden parejas. */
  altoMin?: number;
}) {
  const alto = Math.max(200, datos.length * 38 + 36, altoMin);
  return (
    <Tarjeta titulo="Hallazgos por tipo de regla" ayuda="Haz clic en una barra para ver los documentos afectados."
      extra={<LeyendaMini items={[{ color: COLOR_ERROR, nombre: "Errores" }, { color: COLOR_AVISO, nombre: "Advertencias" }]} />}>
      {cargando ? (
        <Cargando filas={4} />
      ) : datos.length === 0 ? (
        <SinDatos titulo="Sin errores ni advertencias">Todos los documentos pasaron las reglas de validación.</SinDatos>
      ) : (
        <Lienzo alto={alto}>
          <BarChart data={datos} layout="vertical" margin={{ left: 4, right: 20, top: 4, bottom: 4 }} barCategoryGap={9}>
            <CartesianGrid horizontal={false} stroke="#eeeef1" />
            <XAxis type="number" allowDecimals={false} tick={EJE} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="nombre" width={150} tick={<EtiquetaEje ancho={146} />} axisLine={false} tickLine={false} interval={0} />
            <Tooltip cursor={{ fill: "#fff1f2" }} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as DatoRegla | undefined;
              return active && p ? (
                <CajaTooltip titulo={p.nombre} filas={[
                  { color: COLOR_ERROR, etiqueta: "Errores", valor: String(p.errores) },
                  { color: COLOR_AVISO, etiqueta: "Advertencias", valor: String(p.advertencias) },
                  { color: "#a1a1aa", etiqueta: "Documentos", valor: String(p.documentos) },
                ]} />
              ) : null;
            }} />
            {(["errores", "advertencias"] as const).map((clave) => (
              <Bar key={clave} dataKey={clave} stackId="a" isAnimationActive={false} className="cursor-pointer" maxBarSize={30}
                fill={clave === "errores" ? COLOR_ERROR : COLOR_AVISO} radius={clave === "advertencias" ? [0, 6, 6, 0] : 0}
                onClick={(_, i) => onElegir(datos[i].id)}>
                {datos.map((d) => (
                  <Cell key={d.id} fill={clave === "errores" ? COLOR_ERROR : COLOR_AVISO} opacity={activo && activo !== d.id ? 0.25 : 1} />
                ))}
              </Bar>
            ))}
          </BarChart>
        </Lienzo>
      )}
    </Tarjeta>
  );
}

// ── Ranking de rendidores ────────────────────────────────────────────────────
export interface DatoRendidor {
  nombre: string;
  APROBADO: number;
  PENDIENTE: number;
  RECHAZADO: number;
  total: number;
  documentos: number;
}

export function GraficoRendidores({
  datos,
  cargando,
  activo,
  onElegir,
}: {
  datos: DatoRendidor[];
  cargando: boolean;
  activo: string | null;
  onElegir: (nombre: string) => void;
}) {
  const alto = Math.max(200, datos.length * 34 + 36);
  return (
    <Tarjeta titulo="Montos por rendidor" ayuda="Quiénes más rinden, por estado. Haz clic para buscar sus documentos."
      extra={<LeyendaMini items={ESTADOS.map((e) => ({ color: COLOR_ESTADO[e], nombre: ETIQUETA_ESTADO[e] }))} />}>
      {cargando ? (
        <Cargando filas={4} />
      ) : datos.length === 0 ? (
        <SinDatos titulo="Sin documentos" />
      ) : (
        <Lienzo alto={alto}>
          <BarChart data={datos} layout="vertical" margin={{ left: 4, right: 20, top: 4, bottom: 4 }} barCategoryGap={8}>
            <CartesianGrid horizontal={false} stroke="#eeeef1" />
            <XAxis type="number" tick={EJE} axisLine={false} tickLine={false}
              tickFormatter={pesosCorto} />
            <YAxis type="category" dataKey="nombre" width={150} tick={<EtiquetaEje ancho={146} />} axisLine={false} tickLine={false} interval={0} />
            <Tooltip cursor={{ fill: "#fff1f2" }} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as DatoRendidor | undefined;
              return active && p ? (
                <CajaTooltip titulo={`${p.nombre} · ${p.documentos} doc.`} filas={[
                  ...ESTADOS.filter((e) => p[e] > 0).map((e) => ({ color: COLOR_ESTADO[e], etiqueta: ETIQUETA_ESTADO[e], valor: pesos(p[e]) })),
                  { color: "#16161a", etiqueta: "Total", valor: pesos(p.total) },
                ]} />
              ) : null;
            }} />
            {ESTADOS.map((e, i) => (
              <Bar key={e} dataKey={e} stackId="r" isAnimationActive={false} className="cursor-pointer" fill={COLOR_ESTADO[e]}
                radius={i === ESTADOS.length - 1 ? [0, 6, 6, 0] : 0} onClick={(_, k) => onElegir(datos[k].nombre)}>
                {datos.map((d) => <Cell key={d.nombre} fill={COLOR_ESTADO[e]} opacity={activo && activo !== d.nombre ? 0.25 : 1} />)}
              </Bar>
            ))}
          </BarChart>
        </Lienzo>
      )}
    </Tarjeta>
  );
}

// ── Evolucion por fecha del documento ────────────────────────────────────────
export interface DatoDia {
  dia: string; // aaaa-mm-dd
  etiqueta: string; // dd-mm
  APROBADO: number;
  PENDIENTE: number;
  RECHAZADO: number;
}

export function GraficoEvolucion({
  datos,
  cargando,
  medida,
  onMedida,
  rango,
  onRango,
}: {
  datos: DatoDia[];
  cargando: boolean;
  medida: "cantidad" | "monto";
  onMedida: (m: "cantidad" | "monto") => void;
  rango: [number, number] | null; // indices dentro de datos
  onRango: (r: [number, number] | null) => void;
}) {
  const fmtEje = (v: number) =>
    medida === "monto" ? pesosCorto(v) : String(v);
  return (
    <Tarjeta
      titulo="Evolución por fecha del documento"
      ayuda="Arrastra los extremos del selector inferior para filtrar la tabla por rango de fechas."
      extra={
        <div className="flex items-center gap-2">
          {rango && <button onClick={() => onRango(null)} className="text-xs font-semibold text-marca hover:underline">Quitar rango</button>}
          <div className="inline-flex rounded-xl bg-neutral-100 p-0.5 text-xs" role="group" aria-label="Medida del gráfico">
            {(["cantidad", "monto"] as const).map((m) => (
              <button key={m} onClick={() => onMedida(m)} aria-pressed={medida === m}
                className={cn("rounded-lg px-3 py-1 font-semibold transition-all", medida === m ? "bg-white text-marca shadow-sm" : "text-neutral-500 hover:text-neutral-800")}>
                {m === "cantidad" ? "Documentos" : "Monto"}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {cargando ? (
        <Cargando filas={4} />
      ) : datos.length === 0 ? (
        <SinDatos titulo="Sin documentos para graficar" />
      ) : (
        <Lienzo alto={250}>
          <BarChart data={datos} margin={{ left: 0, right: 8, top: 4, bottom: 0 }} barCategoryGap={3}>
            <CartesianGrid vertical={false} stroke="#eeeef1" />
            <XAxis dataKey="etiqueta" tick={EJE} axisLine={false} tickLine={false} minTickGap={14} />
            <YAxis tickFormatter={fmtEje} allowDecimals={false} width={70} tick={EJE} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: "#fff1f2" }} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as DatoDia | undefined;
              if (!active || !p) return null;
              const titulo = new Date(`${p.dia}T12:00:00`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
              const fmt = (v: number) => (medida === "monto" ? pesos(v) : `${v} doc.`);
              return <CajaTooltip titulo={titulo} filas={ESTADOS.filter((e) => p[e] > 0).map((e) => ({ color: COLOR_ESTADO[e], etiqueta: ETIQUETA_ESTADO[e], valor: fmt(p[e]) }))} />;
            }} />
            {ESTADOS.map((e, i, arr) => (
              <Bar key={e} dataKey={e} stackId="d" fill={COLOR_ESTADO[e]} radius={i === arr.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
            ))}
            {datos.length > 3 && (
              <Brush
                dataKey="etiqueta"
                height={24}
                stroke="#d7001f"
                fill="#fff1f2"
                travellerWidth={10}
                startIndex={rango?.[0] ?? 0}
                endIndex={rango?.[1] ?? datos.length - 1}
                onChange={(r) => {
                  const s = r.startIndex ?? 0;
                  const f = r.endIndex ?? datos.length - 1;
                  onRango(s === 0 && f === datos.length - 1 ? null : [s, f]);
                }}
              />
            )}
          </BarChart>
        </Lienzo>
      )}
    </Tarjeta>
  );
}

function LeyendaMini({ items }: { items: { color: string; nombre: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
      {items.map((i) => (
        <li key={i.nombre} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.nombre}</li>
      ))}
    </ul>
  );
}

function Tarjeta({ titulo, ayuda, extra, children }: { titulo: string; ayuda: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="tarjeta min-w-0 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-extrabold text-neutral-900">{titulo}</h2>
          <p className="text-[11px] text-neutral-400">{ayuda}</p>
        </div>
        {extra}
      </div>
      {children}
    </div>
  );
}
