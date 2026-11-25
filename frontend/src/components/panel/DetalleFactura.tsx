// Panel lateral con todo lo de un documento: cabecera, lineas (IVA aparte),
// errores y advertencias con enlace a la politica, y respuesta del ERP.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Link2, Scale, Send, XCircle,
} from "lucide-react";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { enlacePolitica, interpretarMotivo } from "@/lib/reglas";
import { fecha, fechaHora, pesos } from "@/lib/formato";
import { Cargando, ErrorCarga, SinDatos } from "./Estados";
import { InsigniaErp, InsigniaEstado, InsigniaNivel } from "./Insignias";
import { Carga, DetalleFactura as Detalle, EstadoFactura, LineaFactura } from "./tipos";
import { cn } from "@/lib/utils";

const esIva = (l: LineaFactura) => /^\[IVA\]/i.test(l.descripcion);

export default function DetalleFactura({
  nro,
  onCerrar,
  puedeEditar,
  onCambiarEstado,
  posicion,
  onAnterior,
  onSiguiente,
  version = 0,
}: {
  nro: string | null;
  onCerrar: () => void;
  puedeEditar: boolean;
  onCambiarEstado: (nros: string[], estado: EstadoFactura) => Promise<boolean>;
  posicion?: { indice: number; total: number } | null; // dentro de la lista filtrada
  onAnterior?: () => void;
  onSiguiente?: () => void;
  version?: number; // cambia cuando el panel recarga datos -> refresca el detalle
}) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    if (!nro) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/admin?doc=${encodeURIComponent(nro)}`);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      /* el portapapeles puede estar bloqueado; no es critico */
    }
  };
  const [carga, setCarga] = useState<Carga<Detalle>>({ estado: "cargando" });
  const [guardando, setGuardando] = useState(false);

  const [refrescando, setRefrescando] = useState(false);
  const hayDatos = useRef(false);

  // Si ya hay un documento en pantalla (navegar anterior/siguiente, recarga),
  // se mantiene visible atenuado en vez de volver al esqueleto.
  const cargar = useCallback(async (n: string) => {
    if (hayDatos.current) setRefrescando(true);
    else setCarga({ estado: "cargando" });
    try {
      const res = await fetch(`/api/facturas/${encodeURIComponent(n)}/detalle`, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 404 ? "El documento ya no existe en el panel." : `Error ${res.status}`);
      setCarga({ estado: "listo", datos: await res.json() });
      hayDatos.current = true;
    } catch (e) {
      setCarga({ estado: "error", mensaje: (e as Error).message });
      hayDatos.current = false;
    } finally {
      setRefrescando(false);
    }
  }, []);

  useEffect(() => {
    if (nro) cargar(nro);
    else hayDatos.current = false;
  }, [nro, cargar, version]);

  const cambiar = async (estado: EstadoFactura) => {
    if (!nro) return;
    setGuardando(true);
    const ok = await onCambiarEstado([nro], estado);
    setGuardando(false);
    if (ok) cargar(nro);
  };

  return (
    <Sheet open={nro !== null} onOpenChange={(o) => !o && onCerrar()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <SheetHeader className="sticky top-0 z-10 border-b bg-white/95 px-5 py-4 backdrop-blur">
          <div className="flex items-center gap-2 pr-8">
            <SheetTitle className="font-mono text-lg">{nro}</SheetTitle>
            <button
              onClick={copiar}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Copiar enlace a este documento"
              title="Copiar enlace a este documento"
            >
              {copiado ? <Check className="h-4 w-4 text-green-600" /> : <Link2 className="h-4 w-4" />}
            </button>
            {posicion && (
              <div className="ml-auto flex items-center gap-1">
                <span className="mr-1 text-xs tabular-nums text-slate-400">{posicion.indice + 1} de {posicion.total}</span>
                <Button variant="outline" size="icon" className="h-7 w-7" onClick={onAnterior} disabled={posicion.indice <= 0} aria-label="Documento anterior" title="Documento anterior (←)">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="icon" className="h-7 w-7" onClick={onSiguiente} disabled={posicion.indice >= posicion.total - 1} aria-label="Documento siguiente" title="Documento siguiente (→)">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
          <SheetDescription>Cabecera, líneas, hallazgos del ETL y respuesta del ERP.</SheetDescription>
        </SheetHeader>

        {carga.estado === "cargando" && <Cargando filas={8} className="px-5" />}
        {carga.estado === "error" && <ErrorCarga mensaje={carga.mensaje} onReintentar={() => nro && cargar(nro)} />}
        {carga.estado === "listo" && (
          <div className={cn("transition-opacity", refrescando && "pointer-events-none opacity-50")} aria-busy={refrescando}>
            <Contenido d={carga.datos} puedeEditar={puedeEditar} guardando={guardando} onCambiar={cambiar} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Contenido({
  d,
  puedeEditar,
  guardando,
  onCambiar,
}: {
  d: Detalle;
  puedeEditar: boolean;
  guardando: boolean;
  onCambiar: (e: EstadoFactura) => void;
}) {
  const c = d.cabecera;
  const gastos = d.lineas.filter((l) => !esIva(l));
  const iva = d.lineas.filter(esIva);
  const neto = gastos.reduce((s, l) => s + l.montoLinea, 0);
  const totalIva = iva.reduce((s, l) => s + l.montoLinea, 0);
  const sumaLineas = neto + totalIva;
  const cuadra = c ? Math.abs(c.importeFactura - sumaLineas) <= 1 : false;

  const hallazgos = d.errores
    .map((e) => ({ ...interpretarMotivo(e.motivo), id: e.id ?? e.motivo }))
    .sort((a, b) => (a.nivel === b.nivel ? (a.linea ?? 0) - (b.linea ?? 0) : a.nivel === "ERROR" ? -1 : 1));
  const respuesta = d.respuestas[0];

  return (
    <div className="space-y-5 px-5 py-4">
      <Recorrido estado={c?.estadoFlexfield ?? null} descripcion={c?.descripcionEstado ?? ""} erp={respuesta?.estadoErp} />

      {/* Cabecera */}
      {c ? (
        <Bloque titulo="Cabecera">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Dato etiqueta="Rendidor" valor={c.nombreProveedor} ancho />
            <Dato etiqueta="Importe" valor={<span className="font-semibold tabular-nums">{pesos(c.importeFactura)}</span>} />
            <Dato etiqueta="Fecha del documento" valor={fecha(c.fechaFactura)} />
            <Dato etiqueta="Estado" valor={<InsigniaEstado estado={c.estadoFlexfield} />} />
            <Dato etiqueta="Respuesta del ERP" valor={<InsigniaErp estado={respuesta?.estadoErp} />} />
            <Dato etiqueta="Resultado de la validación" valor={<span className="text-slate-600">{c.descripcionEstado}</span>} ancho />
          </dl>
          {puedeEditar && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" className="gap-1 bg-green-600 text-white hover:bg-green-700" disabled={guardando || c.estadoFlexfield === "APROBADO"} onClick={() => onCambiar("APROBADO")}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar
              </Button>
              <Button size="sm" variant="destructive" className="gap-1" disabled={guardando || c.estadoFlexfield === "RECHAZADO"} onClick={() => onCambiar("RECHAZADO")}>
                <XCircle className="h-3.5 w-3.5" /> Rechazar
              </Button>
            </div>
          )}
        </Bloque>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Este número solo aparece en los hallazgos del ETL: no tiene cabecera en el archivo de origen
          (por ejemplo, una línea huérfana), por eso no se registró como documento.
        </div>
      )}

      {/* Lineas */}
      {c && (
        <Bloque titulo={`Líneas (${d.lineas.length})`}>
          {d.lineas.length === 0 ? (
            <SinDatos titulo="El documento no tiene líneas de detalle" className="py-6" />
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr><th className="w-10 px-3 py-2 text-left">#</th><th className="px-3 py-2 text-left">Descripción</th><th className="px-3 py-2 text-right">Monto</th></tr>
                </thead>
                <tbody className="divide-y">
                  {gastos.map((l) => (
                    <tr key={l.nroLinea}><td className="px-3 py-1.5 font-mono text-xs text-slate-400">{l.nroLinea}</td><td className="px-3 py-1.5">{l.descripcion}</td><td className={cn("px-3 py-1.5 text-right tabular-nums", l.montoLinea <= 0 && "font-semibold text-red-600")}>{pesos(l.montoLinea)}</td></tr>
                  ))}
                  {iva.length > 0 && (
                    <tr className="bg-slate-50/70"><td colSpan={3} className="px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Impuestos (IVA crédito fiscal)</td></tr>
                  )}
                  {iva.map((l) => (
                    <tr key={l.nroLinea} className="bg-slate-50/70"><td className="px-3 py-1.5 font-mono text-xs text-slate-400">{l.nroLinea}</td><td className="px-3 py-1.5 text-slate-600">{l.descripcion.replace(/^\[IVA\]\s*/i, "")}</td><td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{pesos(l.montoLinea)}</td></tr>
                  ))}
                </tbody>
                <tfoot className="border-t bg-slate-50 text-sm">
                  <Fila etiqueta="Neto" valor={pesos(neto)} />
                  <Fila etiqueta="IVA" valor={pesos(totalIva)} />
                  <Fila etiqueta="Suma de líneas" valor={pesos(sumaLineas)} fuerte />
                  <tr>
                    <td colSpan={3} className="px-3 py-2">
                      <div className={cn("flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium", cuadra ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>
                        <span className="flex items-center gap-1.5"><Scale className="h-3.5 w-3.5" />{cuadra ? "Cuadra con la cabecera" : `No cuadra: la cabecera dice ${pesos(c.importeFactura)}`}</span>
                        <Link href={enlacePolitica("cuadratura")} className="underline underline-offset-2">Regla</Link>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Bloque>
      )}

      {/* Hallazgos */}
      <Bloque titulo={`Errores y advertencias (${hallazgos.length})`}>
        {hallazgos.length === 0 ? (
          <SinDatos titulo="Sin hallazgos" className="py-6">El documento pasó todas las reglas de validación.</SinDatos>
        ) : (
          <ul className="space-y-2">
            {hallazgos.map((h) => (
              <li key={h.id} className={cn("rounded-lg border px-3 py-2.5", h.nivel === "ERROR" ? "border-red-200 bg-red-50/50" : "border-amber-200 bg-amber-50/50")}>
                <div className="flex flex-wrap items-center gap-2">
                  <InsigniaNivel nivel={h.nivel} />
                  <span className="text-xs font-medium text-slate-500">{h.regla.nombre}</span>
                  {h.linea !== null && <span className="text-xs text-slate-400">· Línea {h.linea}</span>}
                </div>
                <p className="mt-1 text-sm text-slate-800">{h.texto}</p>
                <Link href={enlacePolitica(h.regla.seccion)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline">
                  <BookOpen className="h-3 w-3" /> Ver la regla en la política
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Bloque>

      {/* ERP */}
      <Bloque titulo="Respuesta del ERP">
        {respuesta ? (
          <div className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm">
            <span className="flex items-center gap-2"><Send className="h-4 w-4 text-slate-400" /><InsigniaErp estado={respuesta.estadoErp} /></span>
            <span className="text-xs text-slate-500">{fechaHora(respuesta.fechaRespuesta)}</span>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-slate-500">
            {c?.estadoFlexfield === "RECHAZADO" || !c
              ? "Sin respuesta: el documento quedó retenido por errores y no se envió al ERP."
              : "Aún no hay respuesta del ERP para este documento."}
            {" "}
            <Link href={enlacePolitica("estados")} className="inline-flex items-center gap-0.5 text-red-700 hover:underline">
              Estados de un documento <ExternalLink className="h-3 w-3" />
            </Link>
          </p>
        )}
        {d.respuestas.length > 1 && (
          <p className="mt-1 text-[11px] text-slate-400">{d.respuestas.length} respuestas registradas; se muestra la más reciente.</p>
        )}
      </Bloque>
    </div>
  );
}

// Recorrido del documento: ETL -> validacion -> envio al ERP -> respuesta
type Paso = { titulo: string; detalle: string; tono: "ok" | "aviso" | "falla" | "espera" };

function Recorrido({ estado, descripcion, erp }: { estado: EstadoFactura | null; descripcion: string; erp?: string }) {
  const manual = /manualmente/i.test(descripcion);
  const noEnviado = estado === "RECHAZADO" || estado === null || /NO enviado/i.test(descripcion);
  const pasos: Paso[] = [
    { titulo: "Recibido", detalle: "Leído por el ETL", tono: estado === null ? "falla" : "ok" },
    {
      titulo: "Validado",
      detalle: estado === null ? "Sin cabecera" : manual ? "Cambio manual" : estado === "APROBADO" ? "Sin observaciones" : estado === "PENDIENTE" ? "Con advertencias" : "Con errores",
      tono: estado === "APROBADO" ? "ok" : estado === "PENDIENTE" ? "aviso" : "falla",
    },
    { titulo: "Enviado al ERP", detalle: noEnviado ? "Retenido" : "Incluido en el CSV", tono: noEnviado ? "falla" : "ok" },
    {
      titulo: "Respuesta ERP",
      detalle: erp === "CONTABILIZADO" ? "Contabilizado" : erp === "RECHAZADO_ERP" ? "Rechazado" : erp ? "En proceso" : noEnviado ? "No aplica" : "Esperando",
      tono: erp === "CONTABILIZADO" ? "ok" : erp === "RECHAZADO_ERP" ? "falla" : "espera",
    },
  ];
  const estilo = {
    ok: "bg-green-500 text-white",
    aviso: "bg-amber-500 text-white",
    falla: "bg-red-500 text-white",
    espera: "bg-slate-200 text-slate-500",
  };
  const linea = { ok: "bg-green-300", aviso: "bg-amber-300", falla: "bg-red-200", espera: "bg-slate-200" };
  return (
    <ol className="flex items-start" aria-label="Recorrido del documento">
      {pasos.map((p, i) => (
        <li key={p.titulo} className="relative flex flex-1 flex-col items-center text-center">
          {i > 0 && <span className={cn("absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2", linea[pasos[i - 1].tono])} aria-hidden />}
          <span className={cn("relative z-[1] flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ring-4 ring-white", estilo[p.tono])}>
            {p.tono === "ok" ? <Check className="h-3.5 w-3.5" /> : p.tono === "falla" ? <XCircle className="h-3.5 w-3.5" /> : i + 1}
          </span>
          <span className="mt-1.5 text-[11px] font-semibold text-slate-700">{p.titulo}</span>
          <span className="text-[10px] text-slate-400">{p.detalle}</span>
        </li>
      ))}
    </ol>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">{titulo}</h3>
      {children}
    </section>
  );
}

function Dato({ etiqueta, valor, ancho }: { etiqueta: string; valor: React.ReactNode; ancho?: boolean }) {
  return (
    <div className={cn(ancho && "col-span-2")}>
      <dt className="text-[11px] text-slate-400">{etiqueta}</dt>
      <dd className="text-slate-800">{valor}</dd>
    </div>
  );
}

function Fila({ etiqueta, valor, fuerte }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    <tr>
      <td colSpan={2} className={cn("px-3 py-1 text-right text-xs text-slate-500", fuerte && "font-semibold text-slate-700")}>{etiqueta}</td>
      <td className={cn("px-3 py-1 text-right tabular-nums", fuerte && "font-semibold")}>{valor}</td>
    </tr>
  );
}
