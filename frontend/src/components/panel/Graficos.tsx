// Graficos del panel (recharts). Al hacer clic en un segmento o barra se
// filtra la tabla de documentos.
import {
  Bar, BarChart, Brush, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { useMemo } from "react";
import { COLOR_ESTADO, ETIQUETA_ESTADO, EstadoFactura } from "./tipos";
import { Cargando, SinDatos } from "./Estados";
import { cn } from "@/lib/utils";

export function GraficoEstados({
  conteo,
  cargando,
  activo,
  onElegir,
}: {
  conteo: Record<EstadoFactura, number>;
  cargando: boolean;
  activo: EstadoFactura | null;
  onElegir: (e: EstadoFactura) => void;
}) {
  // Memorizado: si los datos cambian de identidad, recharts repite la animacion
  const datos = useMemo(
    () =>
      (["APROBADO", "PENDIENTE", "RECHAZADO"] as EstadoFactura[])
        .map((e) => ({ estado: e, nombre: ETIQUETA_ESTADO[e], valor: conteo[e] }))
        .filter((d) => d.valor > 0),
    [conteo],
  );
  const total = datos.reduce((s, d) => s + d.valor, 0);

  return (
    <Tarjeta titulo="Distribución por estado" ayuda="Haz clic en un segmento para filtrar la tabla.">
      {cargando ? (
        <Cargando filas={4} />
      ) : total === 0 ? (
        <SinDatos titulo="Sin documentos">Ejecuta el ETL para ver la distribución.</SinDatos>
      ) : (
        <div className="flex h-[220px] items-center gap-2">
          <div className="relative h-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={datos}
                  dataKey="valor"
                  nameKey="nombre"
                  innerRadius="58%"
                  outerRadius="90%"
                  paddingAngle={2}
                  animationDuration={600}
                  stroke="#fff"
                  strokeWidth={2}
                  onClick={(_, i) => onElegir(datos[i].estado)}
                  className="cursor-pointer outline-none"
                >
                  {datos.map((d) => (
                    <Cell
                      key={d.estado}
                      fill={COLOR_ESTADO[d.estado]}
                      opacity={activo && activo !== d.estado ? 0.3 : 1}
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => [`${v} documento(s)`, ""]} separator="" />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold tabular-nums text-slate-800">{total}</span>
              <span className="text-[11px] text-slate-400">documentos</span>
            </div>
          </div>
          <ul className="w-36 space-y-1.5">
            {datos.map((d) => (
              <li key={d.estado}>
                <button
                  onClick={() => onElegir(d.estado)}
                  aria-pressed={activo === d.estado}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-slate-50",
                    activo === d.estado && "bg-slate-100 font-semibold",
                  )}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR_ESTADO[d.estado] }} />
                  <span className="flex-1 text-slate-600">{d.nombre}</span>
                  <span className="tabular-nums text-slate-800">{d.valor}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Tarjeta>
  );
}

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
}: {
  datos: DatoRegla[];
  cargando: boolean;
  activo: string | null;
  onElegir: (id: string) => void;
}) {
  const alto = Math.max(180, datos.length * 34 + 40);
  return (
    <Tarjeta titulo="Hallazgos por tipo de regla" ayuda="Haz clic en una barra para ver los documentos afectados.">
      {cargando ? (
        <Cargando filas={4} />
      ) : datos.length === 0 ? (
        <SinDatos titulo="Sin errores ni advertencias">Todos los documentos pasaron las reglas de validación.</SinDatos>
      ) : (
        <div style={{ height: alto }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datos} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }} barCategoryGap={8}>
              <CartesianGrid horizontal={false} stroke="#e2e8f0" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="nombre" width={150} tick={{ fontSize: 12, fill: "#334155" }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                formatter={(v, n) => [v, n === "errores" ? "Errores" : "Advertencias"]}
                labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.documentos ?? 0} documento(s)`}
              />
              <Legend formatter={(v) => (v === "errores" ? "Errores" : "Advertencias")} wrapperStyle={{ fontSize: 12 }} />
              {(["errores", "advertencias"] as const).map((clave) => (
                <Bar
                  key={clave}
                  dataKey={clave}
                  stackId="a"
                  fill={clave === "errores" ? "#dc2626" : "#f59e0b"}
                  radius={clave === "advertencias" ? [0, 4, 4, 0] : 0}
                  className="cursor-pointer"
                  animationDuration={500}
                  onClick={(_, i) => onElegir(datos[i].id)}
                >
                  {datos.map((d) => (
                    <Cell
                      key={d.id}
                      fill={clave === "errores" ? "#dc2626" : "#f59e0b"}
                      opacity={activo && activo !== d.id ? 0.3 : 1}
                    />
                  ))}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Tarjeta>
  );
}

// ── Evolucion por fecha del documento ─────────────────────────────────────────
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
    medida === "monto" ? (v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : `$${Math.round(v / 1000)}k`) : String(v);
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Evolución por fecha del documento</h2>
          <p className="text-[11px] text-slate-400">Arrastra los extremos del selector inferior para filtrar la tabla por rango de fechas.</p>
        </div>
        <div className="flex items-center gap-2">
          {rango && (
            <button onClick={() => onRango(null)} className="text-xs font-medium text-red-700 hover:underline">Quitar rango</button>
          )}
          <div className="inline-flex rounded-lg border p-0.5 text-xs" role="group" aria-label="Medida del gráfico">
            {(["cantidad", "monto"] as const).map((m) => (
              <button
                key={m}
                onClick={() => onMedida(m)}
                aria-pressed={medida === m}
                className={cn("rounded-md px-2.5 py-1 font-medium transition-colors", medida === m ? "bg-slate-800 text-white" : "text-slate-500 hover:text-slate-800")}
              >
                {m === "cantidad" ? "Documentos" : "Monto"}
              </button>
            ))}
          </div>
        </div>
      </div>
      {cargando ? (
        <Cargando filas={4} />
      ) : datos.length === 0 ? (
        <SinDatos titulo="Sin documentos para graficar" />
      ) : (
        <div className="h-[230px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datos} margin={{ left: 0, right: 8, top: 4, bottom: 0 }} barCategoryGap={2}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} minTickGap={12} />
              <YAxis tickFormatter={fmtEje} allowDecimals={false} width={52} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                formatter={(v, n) => [medida === "monto" ? `$${Math.round(Number(v)).toLocaleString("es-CL")}` : `${v} doc.`, ETIQUETA_ESTADO[n as EstadoFactura] ?? n]}
                labelFormatter={(l, p) => (p?.[0]?.payload?.dia ? new Date(`${p[0].payload.dia}T12:00:00`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }) : l)}
              />
              {(["APROBADO", "PENDIENTE", "RECHAZADO"] as EstadoFactura[]).map((e, i, arr) => (
                <Bar key={e} dataKey={e} stackId="d" fill={COLOR_ESTADO[e]} radius={i === arr.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
              ))}
              {datos.length > 3 && (
                <Brush
                  dataKey="etiqueta"
                  height={22}
                  stroke="#94a3b8"
                  travellerWidth={8}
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
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function Tarjeta({ titulo, ayuda, children }: { titulo: string; ayuda: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="mb-2">
        <h2 className="text-sm font-semibold text-slate-800">{titulo}</h2>
        <p className="text-[11px] text-slate-400">{ayuda}</p>
      </div>
      {children}
    </div>
  );
}
