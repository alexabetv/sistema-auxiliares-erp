// Detalle de una rendicion vista por el trabajador: recorrido, gastos,
// observaciones con "que debes hacer" y respuesta del ERP.
import Link from "next/link";
import { useState } from "react";
import { BookOpen, Check, Clock, FileText, Lightbulb, Loader2, Send, Undo2, XCircle } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { InsigniaErp, InsigniaNivel } from "@/components/panel/Insignias";
import { enlacePolitica, URL_POLITICA_PORTAL } from "@/lib/reglas";
import { fecha, fechaHora, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { COLOR, ETIQUETA, QUE_HACER, Rendicion } from "./modelo";

export function InsigniaPortal({ estado }: { estado: Rendicion["estado"] }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold"
      style={{ color: COLOR[estado], borderColor: `${COLOR[estado]}40`, background: `${COLOR[estado]}12` }}>
      <span className={cn("h-1.5 w-1.5 rounded-full", estado === "EN_REVISION" && "animate-pulse")} style={{ background: COLOR[estado] }} />
      {ETIQUETA[estado]}
    </span>
  );
}

type Tono = "ok" | "aviso" | "falla" | "espera" | "activo";
function Recorrido({ r }: { r: Rendicion }) {
  const enviadoErp = r.estado === "APROBADO" || r.estado === "PENDIENTE";
  const pasos: { t: string; d: string; tono: Tono }[] = [
    { t: "Enviada", d: r.origen === "PORTAL" ? "Desde el portal" : "Desde la plataforma", tono: r.estado === "ANULADA" ? "falla" : "ok" },
    {
      t: "Revisión",
      d: r.estado === "EN_REVISION" ? "Próxima corrida" : r.estado === "ANULADA" ? "Anulada" : r.estado === "APROBADO" ? "Sin observaciones" : r.estado === "PENDIENTE" ? "Con observaciones" : "Con errores",
      tono: r.estado === "EN_REVISION" ? "activo" : r.estado === "APROBADO" ? "ok" : r.estado === "PENDIENTE" ? "aviso" : r.estado === "ANULADA" ? "espera" : "falla",
    },
    { t: "Contabilidad", d: enviadoErp ? "Enviada al ERP" : r.estado === "RECHAZADO" ? "Retenida" : "Pendiente", tono: enviadoErp ? "ok" : r.estado === "RECHAZADO" ? "falla" : "espera" },
    {
      t: "Contabilizada",
      d: r.erp === "CONTABILIZADO" ? "Lista" : r.erp === "RECHAZADO_ERP" ? "Rechazada por el ERP" : enviadoErp ? "Esperando ERP" : "—",
      tono: r.erp === "CONTABILIZADO" ? "ok" : r.erp === "RECHAZADO_ERP" ? "falla" : enviadoErp ? "activo" : "espera",
    },
  ];
  const estilo: Record<Tono, string> = {
    ok: "bg-green-500 text-white", aviso: "bg-amber-500 text-white", falla: "bg-red-500 text-white",
    espera: "bg-slate-200 text-slate-500", activo: "bg-blue-500 text-white ring-4 ring-blue-100",
  };
  return (
    <ol className="flex items-start rounded-xl border bg-slate-50/60 px-2 py-3" aria-label="Recorrido de la rendición">
      {pasos.map((p, i) => (
        <li key={p.t} className="relative flex flex-1 flex-col items-center text-center">
          {i > 0 && <span className={cn("absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2", pasos[i - 1].tono === "ok" ? "bg-green-300" : "bg-slate-200")} aria-hidden />}
          <span className={cn("relative z-[1] flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold", estilo[p.tono])}>
            {p.tono === "ok" ? <Check className="h-3.5 w-3.5" /> : p.tono === "falla" ? <XCircle className="h-3.5 w-3.5" /> : p.tono === "activo" ? <Clock className="h-3.5 w-3.5" /> : i + 1}
          </span>
          <span className="mt-1.5 text-[11px] font-semibold text-slate-700">{p.t}</span>
          <span className="text-[10px] text-slate-500">{p.d}</span>
        </li>
      ))}
    </ol>
  );
}

export default function DetalleRendicion({ r, onCerrar, onAnular }: {
  r: Rendicion | null;
  onCerrar: () => void;
  onAnular: (id: string) => Promise<void>;
}) {
  const [anulando, setAnulando] = useState(false);
  const lineasDoc = r?.documento?.lineas ?? [];
  const gastos = lineasDoc.filter((l) => !/^\[IVA\]/i.test(l.descripcion));
  const iva = lineasDoc.filter((l) => /^\[IVA\]/i.test(l.descripcion));
  const errores = r?.hallazgos.filter((h) => h.nivel === "ERROR") ?? [];

  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && onCerrar()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {r && (
          <>
            <SheetHeader className="sticky top-0 z-10 border-b bg-white/95 px-5 py-4 backdrop-blur">
              <div className="flex items-center gap-3 pr-8">
                <SheetTitle className="font-mono text-lg">{r.nro}</SheetTitle>
                <InsigniaPortal estado={r.estado} />
              </div>
              <SheetDescription className="line-clamp-2">{r.descripcion}</SheetDescription>
            </SheetHeader>

            <div className="space-y-5 px-5 py-4">
              <Recorrido r={r} />

              <div className="grid grid-cols-3 gap-3">
                <Dato etiqueta="Monto" valor={<span className="text-lg font-bold tabular-nums">{pesos(r.monto)}</span>} />
                <Dato etiqueta="Fecha" valor={fecha(r.fecha)} />
                <Dato etiqueta="Contabilidad (ERP)" valor={<InsigniaErp estado={r.erp} />} />
              </div>

              {/* Que hacer: lo primero que ve el trabajador si hay problemas */}
              {r.hallazgos.length > 0 && (
                <section>
                  <h3 className={cn("mb-2 flex items-center gap-2 text-sm font-semibold", errores.length ? "text-red-700" : "text-amber-700")}>
                    <Lightbulb className="h-4 w-4" />
                    {errores.length ? "Esta rendición fue rechazada. Esto debes corregir:" : "Tiene observaciones. Revisa lo siguiente:"}
                  </h3>
                  <ul className="space-y-2">
                    {r.hallazgos.map((h, i) => (
                      <li key={i} className={cn("rounded-xl border p-3", h.nivel === "ERROR" ? "border-red-200 bg-red-50/60" : "border-amber-200 bg-amber-50/60")}>
                        <div className="flex flex-wrap items-center gap-2">
                          <InsigniaNivel nivel={h.nivel} />
                          <span className="text-xs font-medium text-slate-500">{h.regla.nombre}{h.linea !== null && ` · Gasto ${h.linea}`}</span>
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-slate-900">{QUE_HACER[h.regla.id] ?? QUE_HACER.otra}</p>
                        <p className="mt-0.5 text-xs text-slate-500">Detalle técnico: {h.texto}</p>
                        <Link href={enlacePolitica(h.regla.seccion, URL_POLITICA_PORTAL)} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline">
                          <BookOpen className="h-3 w-3" /> Qué dice la política
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {r.estado === "EN_REVISION" && (
                <div className="flex gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>Contabilidad la revisará en la próxima corrida del proceso automático. Mientras tanto puedes anularla si te equivocaste y volver a ingresarla.</p>
                </div>
              )}

              {/* Gastos */}
              <section>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Gastos</h3>
                <div className="overflow-hidden rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500">
                      <tr><th className="w-8 px-3 py-2 text-left">#</th><th className="px-3 py-2 text-left">Detalle</th><th className="px-3 py-2 text-right">Monto</th></tr>
                    </thead>
                    <tbody className="divide-y">
                      {r.documento
                        ? gastos.map((l) => (
                          <tr key={l.nroLinea}><td className="px-3 py-2 text-xs text-slate-400">{l.nroLinea}</td><td className="px-3 py-2">{l.descripcion}</td><td className={cn("px-3 py-2 text-right tabular-nums", l.montoLinea <= 0 && "font-semibold text-red-600")}>{pesos(l.montoLinea)}</td></tr>
                        ))
                        : r.solicitud?.lineas.map((l) => (
                          <tr key={l.nroLinea}>
                            <td className="px-3 py-2 text-xs text-slate-400">{l.nroLinea}</td>
                            <td className="px-3 py-2">
                              <p>{l.descripcion}</p>
                              <p className="text-xs text-slate-500">{l.tipoGasto} · CeCo {l.centroCosto} · {fecha(l.fecha)} · Doc. {l.nroComprobante}</p>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {pesos(l.total)}
                              {l.conIva && <p className="text-[11px] text-slate-400">neto {pesos(l.neto)} + IVA {pesos(l.iva)}</p>}
                            </td>
                          </tr>
                        ))}
                      {iva.map((l) => (
                        <tr key={l.nroLinea} className="bg-slate-50/70"><td className="px-3 py-2 text-xs text-slate-400">{l.nroLinea}</td><td className="px-3 py-2 text-slate-600">IVA · {l.descripcion.replace(/^\[IVA\]\s*/i, "")}</td><td className="px-3 py-2 text-right tabular-nums text-slate-600">{pesos(l.montoLinea)}</td></tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t bg-slate-50 font-semibold">
                      <tr><td colSpan={2} className="px-3 py-2 text-right text-xs text-slate-500">Total</td><td className="px-3 py-2 text-right tabular-nums">{pesos(r.monto)}</td></tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              {r.solicitud && (
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Send className="h-3.5 w-3.5" /> Ingresada en el portal el {fechaHora(r.solicitud.creadaEn)}
                  {r.solicitud.anticipo && <> · descuenta el anticipo <span className="font-mono">{r.solicitud.anticipo}</span></>}
                </p>
              )}
              {r.origen === "SISTEMA" && (
                <p className="flex items-center gap-1.5 text-xs text-slate-500"><FileText className="h-3.5 w-3.5" /> Recibida desde la plataforma de rendiciones.</p>
              )}

              {r.estado === "EN_REVISION" && r.solicitud && (
                <Button
                  variant="outline"
                  className="w-full gap-2 border-red-200 text-red-700 hover:bg-red-50"
                  disabled={anulando}
                  onClick={async () => {
                    if (!confirm(`¿Anular ${r.nro}? No se enviará a Contabilidad.`)) return;
                    setAnulando(true);
                    await onAnular(r.solicitud!.id);
                    setAnulando(false);
                  }}
                >
                  {anulando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} Anular esta rendición
                </Button>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="rounded-xl border p-3">
      <p className="text-[11px] text-slate-500">{etiqueta}</p>
      <div className="mt-0.5 text-slate-900">{valor}</div>
    </div>
  );
}
