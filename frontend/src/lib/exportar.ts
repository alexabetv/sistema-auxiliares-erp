// src/lib/exportar.ts — exportaciones del panel (solo navegador).
//
// CSV: separado por punto y coma y con BOM UTF-8, para que Excel en
// configuracion chilena lo abra con columnas y tildes correctas. Montos como
// enteros y fechas dd-mm-aaaa.
// PDF: informe con portada de indicadores, graficos simples, tabla de
// documentos y detalle de hallazgos (src/lib/informePdf.ts). Las librerias del
// PDF se cargan solo al pedirlo, para no agrandar la carga inicial del panel.
import type { ControlETL, EstadoFactura, Factura, RespuestaERP } from "@/components/panel/tipos";
import { ETIQUETA_ESTADO } from "@/components/panel/tipos";
import { ETIQUETA_ERP } from "@/components/panel/Insignias";
import type { Hallazgo } from "@/lib/reglas";

export interface DatosExportacion {
  documentos: Factura[]; // los que se ven con los filtros actuales
  totalSinFiltros: number;
  hallazgos: Map<string, Hallazgo[]>;
  erp: Map<string, RespuestaERP>;
  filtros: string[]; // descripcion legible de cada filtro aplicado
  usuario: string;
  ultimaCorrida: ControlETL | null;
}

const fechaCorta = (iso: string) => {
  const d = iso.slice(0, 10);
  return `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
};
export const etiquetaErp = (e?: string) => (e ? ETIQUETA_ERP[e] ?? e : "Sin respuesta");
const marcaTiempo = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

function descargar(contenido: BlobPart, tipo: string, nombre: string) {
  const blob = new Blob([contenido], { type: tipo });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csv(filas: (string | number)[][]) {
  const celda = (v: string | number) => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n");
}

/** Un documento por fila, con su estado, respuesta del ERP y resumen de hallazgos. */
export function exportarCsvDocumentos(d: DatosExportacion) {
  const filas: (string | number)[][] = [[
    "N.º documento", "Rendidor", "Fecha documento", "Importe (CLP)", "Estado", "Resultado de la validación",
    "Respuesta del ERP", "Errores", "Advertencias", "Reglas incumplidas",
  ]];
  for (const f of d.documentos) {
    const hs = d.hallazgos.get(f.nroFactura) ?? [];
    filas.push([
      f.nroFactura, f.nombreProveedor, fechaCorta(f.fechaFactura), Math.round(f.importeFactura),
      ETIQUETA_ESTADO[f.estadoFlexfield], f.descripcionEstado, etiquetaErp(d.erp.get(f.nroFactura)?.estadoErp),
      hs.filter((h) => h.nivel === "ERROR").length, hs.filter((h) => h.nivel !== "ERROR").length,
      [...new Set(hs.map((h) => h.regla.nombre))].join(" | "),
    ]);
  }
  descargar(csv(filas), "text/csv;charset=utf-8", `documentos_${marcaTiempo()}.csv`);
  return d.documentos.length;
}

/** Un hallazgo por fila: que regla, en que linea y que dice el validador. */
export function exportarCsvHallazgos(d: DatosExportacion) {
  const filas: (string | number)[][] = [["N.º documento", "Rendidor", "Estado", "Nivel", "Línea", "Regla", "Detalle"]];
  let n = 0;
  for (const f of d.documentos) {
    for (const h of d.hallazgos.get(f.nroFactura) ?? []) {
      filas.push([
        f.nroFactura, f.nombreProveedor, ETIQUETA_ESTADO[f.estadoFlexfield],
        h.nivel === "ERROR" ? "Error" : "Advertencia", h.linea ?? "Cabecera", h.regla.nombre, h.texto,
      ]);
      n++;
    }
  }
  descargar(csv(filas), "text/csv;charset=utf-8", `hallazgos_${marcaTiempo()}.csv`);
  return n;
}

export async function exportarPdf(d: DatosExportacion) {
  const { generarInformePdf } = await import("@/lib/informePdf");
  const bytes = await generarInformePdf(d);
  descargar(bytes, "application/pdf", `informe_rendiciones_${marcaTiempo()}.pdf`);
}

/** Resumen numerico de un conjunto de documentos (lo usan el panel y el PDF). */
export function resumir(documentos: Factura[], erp: Map<string, RespuestaERP>) {
  const conteo: Record<EstadoFactura, number> = { APROBADO: 0, PENDIENTE: 0, RECHAZADO: 0 };
  const montos: Record<EstadoFactura, number> = { APROBADO: 0, PENDIENTE: 0, RECHAZADO: 0 };
  let montoErp = 0;
  let conErp = 0;
  for (const f of documentos) {
    conteo[f.estadoFlexfield]++;
    montos[f.estadoFlexfield] += f.importeFactura;
    if (erp.has(f.nroFactura)) { conErp++; montoErp += f.importeFactura; }
  }
  const total = documentos.length;
  const monto = montos.APROBADO + montos.PENDIENTE + montos.RECHAZADO;
  return { conteo, montos, total, monto, conErp, montoErp, enviado: montos.APROBADO + montos.PENDIENTE };
}

export { fechaCorta };
