// Vista de la politica de rendicion (documento ficticio), compartida por el
// panel (/admin/politicas) y el portal del rendidor (/portal/politica): cada
// pagina la envuelve en su propio layout.
// Cada seccion tiene un ancla estable (#cuadratura, #fechas, ...) que se usa
// para enlazar cada motivo de error con la regla que lo explica.
import type { ComponentType, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Markdown, { resaltar } from "@/components/politica/Markdown";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Politica } from "@/lib/politica";
import { cn } from "@/lib/utils";
import { ArrowLeft, Check, ChevronDown, ChevronsDownUp, ChevronsUpDown, Link2, Search, X } from "lucide-react";
import { useRouter } from "next/router";
import { toast } from "sonner";

export interface PropsLayout {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

// Texto plano aproximado para buscar (sin marcas de markdown)
const plano = (s: string) => s.replace(/[*`>|#]/g, " ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

function contar(texto: string, termino: string) {
  if (!termino) return 0;
  const t = termino.toLowerCase();
  let n = 0;
  let i = plano(texto).toLowerCase().indexOf(t);
  const base = plano(texto).toLowerCase();
  while (i !== -1) { n++; i = base.indexOf(t, i + t.length); }
  return n;
}

export default function VistaPolitica({
  politica,
  Layout,
  volverA,
  textoVolver,
}: {
  politica: Politica;
  Layout: ComponentType<PropsLayout>;
  volverA: string; // si no hay historial, a donde lleva "Volver"
  textoVolver: string;
}) {
  const [buscar, setBuscar] = useState("");
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [activa, setActiva] = useState<string>("");
  const [copiada, setCopiada] = useState<string>("");
  const router = useRouter();

  const copiarEnlace = async (id: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#${id}`);
      setCopiada(id);
      toast.success("Enlace a la sección copiado");
      setTimeout(() => setCopiada(""), 1500);
    } catch {
      toast.error("No se pudo copiar el enlace");
    }
  };

  // Volver: si se llego desde el panel (p. ej. desde un error), regresa a la misma vista
  const volver = () => (window.history.length > 1 ? router.back() : router.push(volverA));

  const termino = buscar.trim().length >= 2 ? buscar.trim() : "";

  const coincidencias = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of politica.secciones) m[s.id] = contar(`${s.titulo}\n${s.cuerpo}`, termino);
    return m;
  }, [politica.secciones, termino]);
  const totalCoincidencias = Object.values(coincidencias).reduce((a, b) => a + b, 0);
  const seccionesConCoincidencias = Object.values(coincidencias).filter((n) => n > 0).length;

  // Abrir una seccion y llevarla a la vista (enlaces del panel: /admin/politicas#cuadratura)
  const irA = useCallback((id: string) => {
    setAbiertas((prev) => new Set(prev).add(id));
    setActiva(id);
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  useEffect(() => {
    const desdeHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id && politica.secciones.some((s) => s.id === id)) irA(id);
    };
    desdeHash();
    window.addEventListener("hashchange", desdeHash);
    return () => window.removeEventListener("hashchange", desdeHash);
  }, [irA, politica.secciones]);

  // Al buscar, se abren las secciones con coincidencias
  useEffect(() => {
    if (!termino) return;
    setAbiertas(new Set(politica.secciones.filter((s) => coincidencias[s.id] > 0).map((s) => s.id)));
  }, [termino, coincidencias, politica.secciones]);

  const alternar = (id: string) =>
    setAbiertas((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const todasAbiertas = abiertas.size === politica.secciones.length;

  return (
    <Layout
      title={politica.titulo}
      subtitle={[politica.empresa, politica.version && `versión ${politica.version}`, politica.vigencia && `vigencia ${politica.vigencia}`].filter(Boolean).join(" · ")}
      actions={
        <Button variant="outline" size="sm" className="gap-1.5" onClick={volver}>
          <ArrowLeft className="h-4 w-4" /> {textoVolver}
        </Button>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        {/* Indice lateral */}
        <aside className="lg:sticky lg:top-5 lg:self-start">
          <nav aria-label="Índice de la política" className="rounded-xl border bg-white p-3 shadow-sm">
            <p className="px-2 pb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Índice</p>
            <ol className="max-h-[calc(100vh-11rem)] space-y-0.5 overflow-y-auto">
              {politica.secciones.map((s) => {
                const n = coincidencias[s.id];
                const apagada = termino && n === 0;
                return (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      onClick={() => irA(s.id)}
                      className={cn(
                        "flex items-start gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors",
                        activa === s.id ? "bg-red-50 font-semibold text-red-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                        apagada && "opacity-40",
                      )}
                    >
                      <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{s.numero}.</span>
                      <span className="flex-1">{s.titulo}</span>
                      {termino && n > 0 && (
                        <span className="rounded-full bg-yellow-200 px-1.5 text-[11px] font-bold text-yellow-900">{n}</span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ol>
          </nav>
        </aside>

        <div className="min-w-0 space-y-4">
          {/* Busqueda y controles */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-3 shadow-sm">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                placeholder="Buscar en la política (por ejemplo: cuadratura, RUT, vencida)…"
                className="pl-9 pr-9"
                aria-label="Buscar en la política"
              />
              {buscar && (
                <button onClick={() => setBuscar("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700" aria-label="Limpiar búsqueda">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {termino && (
              <span className="text-xs text-slate-500" aria-live="polite">
                {totalCoincidencias} coincidencia(s) en {seccionesConCoincidencias} sección(es)
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setAbiertas(todasAbiertas ? new Set() : new Set(politica.secciones.map((s) => s.id)))}
            >
              {todasAbiertas ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
              {todasAbiertas ? "Contraer todo" : "Expandir todo"}
            </Button>
          </div>

          <Markdown texto={politica.aviso} />

          {termino && totalCoincidencias === 0 && (
            <div className="rounded-xl border border-dashed bg-white px-6 py-10 text-center text-sm text-slate-500">
              No hay resultados para «{termino}». Prueba con otra palabra, como «combinación» o «fecha».
            </div>
          )}

          {politica.secciones.map((s) => {
            const abierta = abiertas.has(s.id);
            const apagada = termino && coincidencias[s.id] === 0;
            return (
              <section
                key={s.id}
                id={s.id}
                className={cn(
                  "scroll-mt-5 rounded-xl border bg-white shadow-sm transition-opacity",
                  activa === s.id && "ring-2 ring-red-200",
                  apagada && "opacity-50",
                )}
              >
                <h2 className="group/titulo relative">
                  <button
                    onClick={() => { alternar(s.id); setActiva(s.id); }}
                    aria-expanded={abierta}
                    aria-controls={`${s.id}-cuerpo`}
                    className="flex w-full items-center gap-3 px-5 py-3.5 text-left"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{s.numero}</span>
                    <span className="flex-1 pr-8 font-semibold text-slate-800">{resaltar(s.titulo, termino)}</span>
                    <ChevronDown className={cn("h-5 w-5 text-slate-400 transition-transform", abierta && "rotate-180")} />
                  </button>
                  <button
                    onClick={() => copiarEnlace(s.id)}
                    className="absolute right-12 top-1/2 -translate-y-1/2 rounded p-1 text-slate-300 opacity-0 transition-opacity hover:bg-slate-100 hover:text-slate-700 focus-visible:opacity-100 group-hover/titulo:opacity-100"
                    aria-label={`Copiar enlace a la sección ${s.numero}`}
                    title="Copiar enlace a esta sección"
                  >
                    {copiada === s.id ? <Check className="h-4 w-4 text-green-600" /> : <Link2 className="h-4 w-4" />}
                  </button>
                </h2>
                {abierta && (
                  <div id={`${s.id}-cuerpo`} className="border-t px-5 pb-5 pt-4">
                    <Markdown texto={s.cuerpo} resaltado={termino} onAncla={irA} />
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}
