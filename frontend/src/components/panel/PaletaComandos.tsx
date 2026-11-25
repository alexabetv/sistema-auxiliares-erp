// Paleta de comandos (Ctrl+K / Cmd+K): busca documentos y ejecuta acciones
// (cambiar de pestana, filtrar, abrir secciones de la politica...).
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface Comando {
  id: string;
  grupo: string;
  titulo: string;
  detalle?: string;
  icono?: ReactNode;
  palabras?: string; // texto extra para la busqueda
  accion: () => void;
}

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function PaletaComandos({
  abierta,
  onCerrar,
  comandos,
}: {
  abierta: boolean;
  onCerrar: () => void;
  comandos: Comando[];
}) {
  const [texto, setTexto] = useState("");
  const [activo, setActivo] = useState(0);
  const lista = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (abierta) { setTexto(""); setActivo(0); }
  }, [abierta]);

  const visibles = useMemo(() => {
    const t = normalizar(texto.trim());
    if (!t) return comandos.filter((c) => c.grupo !== "Documentos").concat(comandos.filter((c) => c.grupo === "Documentos").slice(0, 6));
    const partes = t.split(/\s+/);
    return comandos
      .filter((c) => {
        const base = normalizar(`${c.titulo} ${c.detalle ?? ""} ${c.palabras ?? ""} ${c.grupo}`);
        return partes.every((p) => base.includes(p));
      })
      .slice(0, 40);
  }, [texto, comandos]);

  useEffect(() => setActivo(0), [texto]);
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-i="${activo}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activo]);

  const ejecutar = (c: Comando | undefined) => {
    if (!c) return;
    onCerrar();
    // se ejecuta despues de cerrar para no pelear con el foco del dialogo
    setTimeout(c.accion, 0);
  };

  const onTecla = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActivo((a) => Math.min(a + 1, visibles.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); ejecutar(visibles[activo]); }
  };

  // agrupar manteniendo el orden
  const grupos: { nombre: string; items: { c: Comando; i: number }[] }[] = [];
  visibles.forEach((c, i) => {
    const g = grupos.find((x) => x.nombre === c.grupo) ?? grupos[grupos.push({ nombre: c.grupo, items: [] }) - 1];
    g.items.push({ c, i });
  });

  return (
    <Dialog open={abierta} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent showCloseButton={false} className="top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Paleta de comandos</DialogTitle>
        <DialogDescription className="sr-only">Busca un documento o una acción y presiona Enter.</DialogDescription>
        <div className="flex items-center gap-2 border-b px-4">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={onTecla}
            placeholder="Busca un documento, rendidor o acción…"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
            role="combobox"
            aria-expanded
            aria-controls="paleta-lista"
            aria-activedescendant={visibles[activo] ? `paleta-${visibles[activo].id}` : undefined}
          />
          <kbd className="rounded border bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">Esc</kbd>
        </div>
        <ul ref={lista} id="paleta-lista" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {visibles.length === 0 && <li className="px-3 py-8 text-center text-sm text-slate-400">Sin resultados para «{texto}»</li>}
          {grupos.map((g) => (
            <li key={g.nombre} role="presentation">
              <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.nombre}</p>
              <ul role="presentation">
                {g.items.map(({ c, i }) => (
                  <li
                    key={c.id}
                    id={`paleta-${c.id}`}
                    data-i={i}
                    role="option"
                    aria-selected={i === activo}
                    onMouseMove={() => setActivo(i)}
                    onClick={() => ejecutar(c)}
                    className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm", i === activo ? "bg-red-50 text-red-900" : "text-slate-700")}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center text-slate-400">{c.icono}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.titulo}</span>
                      {c.detalle && <span className="block truncate text-xs text-slate-500">{c.detalle}</span>}
                    </span>
                    {i === activo && <CornerDownLeft className="h-3.5 w-3.5 text-red-400" />}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-4 border-t bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          <span><Kbd>↑</Kbd> <Kbd>↓</Kbd> moverse</span>
          <span><Kbd>Enter</Kbd> ejecutar</span>
          <span className="ml-auto"><Kbd>Ctrl</Kbd> <Kbd>K</Kbd> abrir en cualquier momento</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 shadow-[0_1px_0_#e2e8f0]">{children}</kbd>;
}

export function AyudaAtajos({ abierta, onCerrar }: { abierta: boolean; onCerrar: () => void }) {
  const atajos: [ReactNode, string][] = [
    [<><Kbd>Ctrl</Kbd> <Kbd>K</Kbd></>, "Paleta de comandos"],
    [<Kbd key="b">/</Kbd>, "Buscar en la tabla"],
    [<><Kbd>↓</Kbd> <Kbd>↑</Kbd> o <Kbd>j</Kbd> <Kbd>k</Kbd></>, "Moverse por los documentos"],
    [<Kbd key="e">Enter</Kbd>, "Abrir el detalle del documento"],
    [<><Kbd>←</Kbd> <Kbd>→</Kbd></>, "Documento anterior / siguiente (con el detalle abierto)"],
    [<><Kbd>1</Kbd> … <Kbd>4</Kbd></>, "Cambiar de pestaña"],
    [<Kbd key="r">r</Kbd>, "Actualizar datos"],
    [<Kbd key="x">x</Kbd>, "Limpiar filtros"],
    [<Kbd key="esc">Esc</Kbd>, "Cerrar detalle o diálogo"],
    [<Kbd key="q">?</Kbd>, "Mostrar esta ayuda"],
  ];
  return (
    <Dialog open={abierta} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Atajos de teclado</DialogTitle>
        <DialogDescription>Funcionan cuando no estás escribiendo en un campo.</DialogDescription>
        <dl className="divide-y text-sm">
          {atajos.map(([k, d], i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-2">
              <dt className="text-slate-600">{d}</dt>
              <dd className="shrink-0 text-slate-500">{k}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
