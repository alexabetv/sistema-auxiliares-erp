// src/lib/politica.ts
// Lee una politica de content/politicas/*.md y la separa en secciones.
// Solo se usa en el servidor (getStaticProps), por eso puede usar fs.
import fs from "fs";
import path from "path";

export interface SeccionPolitica {
  id: string;
  numero: string;
  titulo: string;
  cuerpo: string; // markdown de la seccion, sin el titulo
}

export interface Politica {
  titulo: string;
  empresa: string;
  version: string;
  vigencia: string;
  aviso: string; // markdown que va antes de la primera seccion
  secciones: SeccionPolitica[];
}

const DIRECTORIO = path.join(process.cwd(), "content", "politicas");

export function leerPolitica(archivo: string): Politica {
  const texto = fs.readFileSync(path.join(DIRECTORIO, archivo), "utf-8").replace(/\r\n/g, "\n");

  // Frontmatter simple (clave: valor)
  const meta: Record<string, string> = {};
  let cuerpo = texto;
  const fm = texto.match(/^---\n([\s\S]*?)\n---\n/);
  if (fm) {
    for (const linea of fm[1].split("\n")) {
      const i = linea.indexOf(":");
      if (i > 0) meta[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
    }
    cuerpo = texto.slice(fm[0].length);
  }

  // "## 6. Cuadratura del documento {#cuadratura}"
  const encabezado = /^## (\d+)\.\s+(.+?)\s*\{#([a-z0-9-]+)\}\s*$/gm;
  const marcas = [...cuerpo.matchAll(encabezado)];
  const aviso = (marcas.length ? cuerpo.slice(0, marcas[0].index) : cuerpo)
    .replace(/^# .*$/m, "") // el titulo H1 lo muestra la pagina
    .trim();

  const secciones = marcas.map((m, i) => {
    const desde = (m.index ?? 0) + m[0].length;
    const hasta = i + 1 < marcas.length ? marcas[i + 1].index : cuerpo.length;
    return { numero: m[1], titulo: m[2], id: m[3], cuerpo: cuerpo.slice(desde, hasta).trim() };
  });

  return {
    titulo: meta.titulo ?? "Política",
    empresa: meta.empresa ?? "",
    version: meta.version ?? "",
    vigencia: meta.vigencia ?? "",
    aviso,
    secciones,
  };
}
