// Rendiciones que los trabajadores enviaron desde el portal y que el ETL aun no
// valida. Se muestran arriba de los documentos para que Contabilidad sepa que
// llegaron; al validarlas el ETL, pasan a la tabla con su estado.
import { useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { pesos } from "@/lib/formato";

interface Recibida { nro: string; nombre: string; descripcion: string; total: number; creadaEn: string }

export default function RecibidasPortal({ version }: { version: number }) {
  const [lista, setLista] = useState<Recibida[]>([]);

  useEffect(() => {
    let vigente = true;
    const cargar = () =>
      fetch("/api/recibidas")
        .then((r) => (r.ok ? r.json() : []))
        .then((d: Recibida[]) => { if (vigente) setLista(d); })
        .catch(() => {});
    cargar();
    const id = setInterval(() => { if (document.visibilityState === "visible") cargar(); }, 30_000);
    return () => { vigente = false; clearInterval(id); };
  }, [version]);

  if (lista.length === 0) return null;
  return (
    <div className="tarjeta border-sky-200 bg-sky-50/60 p-4">
      <div className="flex items-start gap-3">
        <Inbox className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">
            {lista.length === 1 ? "1 rendición recibida del portal" : `${lista.length} rendiciones recibidas del portal`} en espera de validación
          </p>
          <p className="text-xs text-slate-500">
            El ETL las revisa con las mismas reglas en su próxima corrida y entonces aparecen en la tabla con su estado.
          </p>
          <ul className="mt-2 divide-y divide-sky-100 text-sm">
            {lista.slice(0, 5).map((r) => (
              <li key={r.nro} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                <span className="font-mono text-xs font-semibold text-sky-700">{r.nro}</span>
                <span className="font-medium text-slate-700">{r.nombre}</span>
                <span className="min-w-0 flex-1 truncate text-slate-500">{r.descripcion}</span>
                <span className="tabular-nums text-slate-700">{pesos(r.total)}</span>
                <span className="text-xs text-slate-400">
                  {new Date(r.creadaEn).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </li>
            ))}
          </ul>
          {lista.length > 5 && <p className="mt-1 text-xs text-slate-500">y {lista.length - 5} más.</p>}
        </div>
      </div>
    </div>
  );
}
