// Renderizador de Markdown minimo para las politicas de content/politicas.
// Soporta lo que usan esos documentos: parrafos, listas "-", tablas, citas ">",
// **negrita**, `codigo` y [enlaces](#ancla). Si se escribe algo fuera de eso,
// se muestra como texto. Permite resaltar un termino de busqueda.
import Link from "next/link";
import { Fragment, ReactNode } from "react";
import { cn } from "@/lib/utils";

type Bloque =
  | { tipo: "parrafo"; texto: string }
  | { tipo: "lista"; items: string[] }
  | { tipo: "tabla"; cabecera: string[]; filas: string[][] }
  | { tipo: "cita"; texto: string };

function celdas(linea: string) {
  return linea.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
}

function bloques(md: string): Bloque[] {
  const lineas = md.split("\n");
  const out: Bloque[] = [];
  let i = 0;
  while (i < lineas.length) {
    const l = lineas[i];
    if (!l.trim()) { i++; continue; }

    if (l.startsWith(">")) {
      const partes: string[] = [];
      while (i < lineas.length && lineas[i].startsWith(">")) partes.push(lineas[i++].replace(/^>\s?/, ""));
      out.push({ tipo: "cita", texto: partes.join(" ") });
    } else if (l.trim().startsWith("|")) {
      const filas: string[][] = [];
      while (i < lineas.length && lineas[i].trim().startsWith("|")) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lineas[i])) filas.push(celdas(lineas[i]));
        i++;
      }
      out.push({ tipo: "tabla", cabecera: filas[0] ?? [], filas: filas.slice(1) });
    } else if (/^\s*- /.test(l)) {
      const items: string[] = [];
      while (i < lineas.length && (/^\s*- /.test(lineas[i]) || /^\s{2,}\S/.test(lineas[i]))) {
        if (/^\s*- /.test(lineas[i])) items.push(lineas[i].replace(/^\s*- /, ""));
        else items[items.length - 1] += " " + lineas[i].trim(); // continuacion del item
        i++;
      }
      out.push({ tipo: "lista", items });
    } else {
      const partes: string[] = [];
      while (i < lineas.length && lineas[i].trim() && !/^(>|\s*\||\s*- )/.test(lineas[i])) partes.push(lineas[i++].trim());
      out.push({ tipo: "parrafo", texto: partes.join(" ") });
    }
  }
  return out;
}

function escapar(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function resaltar(texto: string, termino: string): ReactNode {
  if (!termino) return texto;
  const partes = texto.split(new RegExp(`(${escapar(termino)})`, "gi"));
  return partes.map((p, i) =>
    i % 2 === 1 ? <mark key={i} className="rounded bg-yellow-200 px-0.5 text-inherit">{p}</mark> : <Fragment key={i}>{p}</Fragment>,
  );
}

function enLinea(texto: string, termino: string, onAncla?: (id: string) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const patron = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  let ultimo = 0;
  let k = 0;
  for (const m of texto.matchAll(patron)) {
    const idx = m.index ?? 0;
    if (idx > ultimo) out.push(<Fragment key={k++}>{resaltar(texto.slice(ultimo, idx), termino)}</Fragment>);
    const t = m[0];
    if (t.startsWith("`")) {
      out.push(<code key={k++} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800">{resaltar(t.slice(1, -1), termino)}</code>);
    } else if (t.startsWith("**")) {
      out.push(<strong key={k++} className="font-semibold text-slate-900">{resaltar(t.slice(2, -2), termino)}</strong>);
    } else {
      const [, etiqueta, href] = t.match(/\[([^\]]+)\]\(([^)]+)\)/)!;
      out.push(
        href.startsWith("#") ? (
          <a key={k++} href={href} onClick={() => onAncla?.(href.slice(1))} className="font-medium text-red-700 underline underline-offset-2 hover:text-red-800">
            {resaltar(etiqueta, termino)}
          </a>
        ) : (
          <Link key={k++} href={href} className="font-medium text-red-700 underline underline-offset-2">{resaltar(etiqueta, termino)}</Link>
        ),
      );
    }
    ultimo = idx + t.length;
  }
  if (ultimo < texto.length) out.push(<Fragment key={k++}>{resaltar(texto.slice(ultimo), termino)}</Fragment>);
  return out;
}

export default function Markdown({
  texto,
  resaltado = "",
  onAncla,
  className,
}: {
  texto: string;
  resaltado?: string;
  onAncla?: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3 text-sm leading-relaxed text-slate-700", className)}>
      {bloques(texto).map((b, i) => {
        if (b.tipo === "parrafo") return <p key={i}>{enLinea(b.texto, resaltado, onAncla)}</p>;
        if (b.tipo === "cita")
          return (
            <blockquote key={i} className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              {enLinea(b.texto, resaltado, onAncla)}
            </blockquote>
          );
        if (b.tipo === "lista")
          return (
            <ul key={i} className="ml-5 list-disc space-y-1.5 marker:text-slate-400">
              {b.items.map((it, j) => <li key={j}>{enLinea(it, resaltado, onAncla)}</li>)}
            </ul>
          );
        return (
          <div key={i} className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>{b.cabecera.map((c, j) => <th key={j} className="px-3 py-2 font-semibold">{enLinea(c, resaltado, onAncla)}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {b.filas.map((f, j) => (
                  <tr key={j}>{f.map((c, x) => <td key={x} className="px-3 py-2 align-top">{enLinea(c, resaltado, onAncla)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
