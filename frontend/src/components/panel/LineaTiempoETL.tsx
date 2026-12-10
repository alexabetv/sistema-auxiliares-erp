// Linea de tiempo de las corridas del ETL (tabla ControlETL).
import { AlertCircle, CheckCircle2, Clock3, FileStack, XCircle } from "lucide-react";
import { duracion, fechaHora } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { Cargando, ErrorCarga, Insignia, SinDatos } from "./Estados";
import { Carga, ControlETL } from "./tipos";

const ESTADOS: Record<string, { etiqueta: string; color: "verde" | "ambar" | "rojo"; Icon: typeof CheckCircle2; punto: string; barra: string }> = {
  EXITOSO: { etiqueta: "Exitosa", color: "verde", Icon: CheckCircle2, punto: "bg-green-500", barra: "bg-green-400" },
  // CON_ERRORES: la corrida termino, pero hubo documentos con hallazgos
  // (retenidos o con observaciones). No es una falla del proceso.
  CON_ERRORES: { etiqueta: "Completada con hallazgos", color: "ambar", Icon: AlertCircle, punto: "bg-amber-500", barra: "bg-amber-400" },
  FALLIDO: { etiqueta: "Fallida", color: "rojo", Icon: XCircle, punto: "bg-red-500", barra: "bg-red-400" },
};
const estadoDe = (e: string) => ESTADOS[e] ?? ESTADOS.CON_ERRORES;

export default function LineaTiempoETL({ carga, onReintentar }: { carga: Carga<ControlETL[]>; onReintentar: () => void }) {
  if (carga.estado === "cargando") return <Cargando filas={5} />;
  if (carga.estado === "error") return <ErrorCarga mensaje={carga.mensaje} onReintentar={onReintentar} />;
  const corridas = carga.datos;
  if (corridas.length === 0) {
    return (
      <SinDatos titulo="El ETL aún no se ha ejecutado">
        Ejecuta <code className="font-mono">python src/etl_aux_erp.py --una-vez</code> en la carpeta <code className="font-mono">etl/</code> para registrar la primera corrida.
      </SinDatos>
    );
  }

  const maxMs = Math.max(...corridas.map((c) => c.duracionMs), 1);
  const completadas = corridas.filter((c) => c.estado !== "FALLIDO").length;
  const promedio = Math.round(corridas.reduce((s, c) => s + c.duracionMs, 0) / corridas.length);

  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Resumen etiqueta="Corridas" valor={String(corridas.length)} />
        <Resumen etiqueta="Completadas sin fallas" valor={`${completadas} de ${corridas.length}`} />
        <Resumen etiqueta="Duración promedio" valor={duracion(promedio)} />
        <Resumen etiqueta="Última corrida" valor={fechaHora(corridas[0].fechaEjecucion)} />
      </div>

      <ol className="relative ml-3 border-l-2 border-slate-200">
        {corridas.map((c, i) => {
          const e = estadoDe(c.estado);
          return (
            <li key={c.id} className="relative pb-4 pl-6 last:pb-0">
              <span className={cn("absolute -left-[9px] top-3 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white", e.punto)} aria-hidden />
              <div className={cn("rounded-lg border bg-white px-4 py-3", i === 0 && "border-slate-300 shadow-sm")}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Insignia color={e.color}><e.Icon className="h-3 w-3" />{e.etiqueta}</Insignia>
                  <span className="text-sm font-medium text-slate-700">{fechaHora(c.fechaEjecucion)}</span>
                  {i === 0 && <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Más reciente</span>}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><FileStack className="h-3.5 w-3.5" />{c.registrosProcesados} documento(s)</span>
                  <span className="flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" />{duracion(c.duracionMs)}</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" title={`Duración relativa a la corrida más lenta (${duracion(maxMs)})`}>
                  <div className={cn("h-full rounded-full", e.barra)} style={{ width: `${Math.max(2, (c.duracionMs / maxMs) * 100)}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Resumen({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="rounded-lg border bg-slate-50 px-3 py-2">
      <p className="text-[11px] text-slate-400">{etiqueta}</p>
      <p className="text-sm font-semibold text-slate-800">{valor}</p>
    </div>
  );
}
