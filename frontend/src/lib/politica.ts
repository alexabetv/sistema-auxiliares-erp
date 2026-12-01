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

// ── Version para el trabajador (portal) ─────────────────────────────────────
// Segregacion de funciones: el trabajador no ve el plan de cuentas, el
// catalogo de combinaciones ni los mensajes tecnicos del validador. Se
// conservan las mismas secciones y anclas (los enlaces "¿Por qué?" del portal
// apuntan a ellas); solo cambia el texto de las secciones contables.
const PARA_TRABAJADOR: Record<string, string> = {
  impuestos: `**[Regla de la empresa]**

- Si tu boleta o factura tiene **IVA recuperable**, márcalo al ingresar el gasto.
  El portal separa solo el monto neto y el IVA; tú ingresas el total pagado.
- Si el gasto es **exento** o la boleta no desglosa IVA, ingrésalo sin IVA.
- Algunas áreas no recuperan IVA. En ese caso el portal no te deja marcarlo.

Contabilidad registra el IVA en la cuenta que corresponde. No necesitas saber cuál es.`,
  combinaciones: `**[Validada en la revisión]**

Cada gasto se registra en la contabilidad según su **tipo** (movilización,
alimentación, traslados, materiales) y el **área** a la que perteneces. Esa
asignación la hace el sistema automáticamente: tú solo eliges el tipo de gasto.

- Si un tipo de gasto **no está habilitado** para tu área, el portal no te deja
  elegirlo.
- Si una rendición se rechaza por este motivo, vuelve a ingresar el gasto con
  otro tipo o consulta a Contabilidad.

El detalle de cuentas y centros de costo es información interna de Contabilidad
y no se muestra en el portal (ver [sección 11](#uso-datos)).`,
  estados: `Después de la revisión, cada rendición queda en uno de estos estados:

| Estado | Qué significa | ¿Descuenta de tu fondo? |
|---|---|---|
| **En revisión** | La enviaste y espera la próxima revisión. Puedes anularla | Queda reservada |
| **Aprobada** | Cumple la política | Sí |
| **Con observaciones** | Fue aceptada, pero Contabilidad la revisará con más detalle | Sí |
| **Rechazada** | No cumple la política | No |

Si tu rendición queda rechazada o con observaciones, el portal te muestra cada
error, por qué la política lo exige y qué debes hacer para corregirlo.`,
};

/** Quita las listas "Mensajes que muestra el panel:" (texto tecnico del validador). */
function sinMensajesTecnicos(cuerpo: string) {
  const lineas = cuerpo.split("\n");
  const fuera: string[] = [];
  let saltando = false;
  for (const l of lineas) {
    if (/^Mensajes que muestra el panel:/i.test(l.trim())) { saltando = true; continue; }
    if (saltando) {
      if (l.trim() === "" || /^\s*-\s|^\s{2,}\S/.test(l)) continue; // lineas de la lista y sus continuaciones
      saltando = false;
    }
    fuera.push(l);
  }
  return fuera.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function versionTrabajador(p: Politica): Politica {
  return {
    ...p,
    secciones: p.secciones.map((s) => ({ ...s, cuerpo: PARA_TRABAJADOR[s.id] ?? sinMensajesTecnicos(s.cuerpo) })),
  };
}
