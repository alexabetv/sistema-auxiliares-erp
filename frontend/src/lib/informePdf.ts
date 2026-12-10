// src/lib/informePdf.ts — informe PDF del panel (se carga solo al pedirlo).
//
// Pagina 1: encabezado, alcance (filtros), indicadores, distribucion por
// estado, hallazgos por regla y ultima corrida del ETL.
// Luego: tabla de documentos y detalle de hallazgos por documento.
// Pie en todas las paginas: fecha de emision, "datos ficticios" y "Pagina x de y".
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ETIQUETA_ESTADO, EstadoFactura } from "@/components/panel/tipos";
import { DatosExportacion, etiquetaErp, fechaCorta, resumir } from "@/lib/exportar";
import { duracion, pesos } from "@/lib/formato";

type RGB = [number, number, number];
const ROJO: RGB = [215, 0, 31];
const ROJO_OSCURO: RGB = [161, 0, 24];
const TINTA: RGB = [22, 22, 26];
const GRIS: RGB = [107, 107, 118];
const LINEA: RGB = [230, 230, 234];
const FONDO: RGB = [246, 246, 247];
const COLOR: Record<EstadoFactura, RGB> = { APROBADO: [22, 163, 74], PENDIENTE: [217, 119, 6], RECHAZADO: ROJO };
const AMBAR: RGB = [245, 158, 11];

const ESTADOS: EstadoFactura[] = ["APROBADO", "PENDIENTE", "RECHAZADO"];

export async function generarInformePdf(d: DatosExportacion): Promise<ArrayBuffer> {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  const M = 14; // margen
  const ancho = W - M * 2;
  const r = resumir(d.documentos, d.erp);
  const emision = new Date().toLocaleString("es-CL", { dateStyle: "long", timeStyle: "short" });

  const color = (c: RGB) => pdf.setTextColor(...c);
  const relleno = (c: RGB) => pdf.setFillColor(...c);
  const texto = (t: string, x: number, y: number, o: { size?: number; bold?: boolean; c?: RGB; align?: "left" | "right" | "center" } = {}) => {
    pdf.setFont("helvetica", o.bold ? "bold" : "normal");
    pdf.setFontSize(o.size ?? 9);
    color(o.c ?? TINTA);
    pdf.text(t, x, y, { align: o.align ?? "left" });
  };
  const titulo = (t: string, y: number) => {
    relleno(ROJO);
    pdf.rect(M, y - 3.6, 1.2, 4.6, "F");
    texto(t, M + 3.5, y, { size: 11, bold: true });
  };

  // ── Encabezado ─────────────────────────────────────────────────────────────
  relleno(ROJO);
  pdf.rect(0, 0, W, 30, "F");
  relleno(ROJO_OSCURO);
  pdf.triangle(W - 70, 0, W, 0, W, 30, "F");
  // logotipo de texto: recuadro blanco "AUX" + "ERP"
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(M, 8, 15, 7.5, 1.2, 1.2, "F");
  texto("AUX", M + 7.5, 13.6, { size: 11, bold: true, c: ROJO, align: "center" });
  texto("ERP", M + 17, 13.6, { size: 11, bold: true, c: [255, 255, 255] });
  texto("Informe de rendiciones de gastos", M, 23, { size: 15, bold: true, c: [255, 255, 255] });
  texto(`Emitido el ${emision}`, W - M, 13.6, { size: 8, c: [255, 230, 233], align: "right" });
  texto(`Por ${d.usuario}`, W - M, 18.5, { size: 8, c: [255, 230, 233], align: "right" });
  texto("Empresa Ficticia S.A. · datos ficticios", W - M, 23.4, { size: 8, c: [255, 230, 233], align: "right" });

  // ── Alcance ────────────────────────────────────────────────────────────────
  let y = 40;
  relleno(FONDO);
  pdf.roundedRect(M, y - 5, ancho, 12, 2, 2, "F");
  texto("Alcance:", M + 4, y, { bold: true, size: 8.5 });
  const alcance = d.filtros.length
    ? `${r.total} de ${d.totalSinFiltros} documentos · ${d.filtros.join(" · ")}`
    : `Todos los documentos publicados por el ETL (${r.total}).`;
  texto(pdf.splitTextToSize(alcance, ancho - 25)[0], M + 19, y, { size: 8.5, c: GRIS });
  if (d.ultimaCorrida) {
    const c = d.ultimaCorrida;
    // Mismas etiquetas que el panel: CON_ERRORES es una corrida que termino bien con documentos retenidos
    const estadoCorrida = ({ EXITOSO: "exitosa", CON_ERRORES: "completada con hallazgos", FALLIDO: "fallida" } as Record<string, string>)[c.estado]
      ?? c.estado.toLowerCase();
    texto(`Última corrida del ETL: ${new Date(c.fechaEjecucion).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" })} · ${estadoCorrida} ·${c.registrosProcesados} registros · ${duracion(c.duracionMs)}`,
      M + 4, y + 4.6, { size: 7.5, c: GRIS });
  }

  // ── Indicadores ────────────────────────────────────────────────────────────
  y = 58;
  titulo("Resumen", y);
  y += 5;
  const kpis: { etiqueta: string; valor: string; detalle: string; c: RGB }[] = [
    { etiqueta: "Documentos", valor: String(r.total), detalle: pesos(r.monto), c: TINTA },
    { etiqueta: "Aprobados", valor: String(r.conteo.APROBADO), detalle: pesos(r.montos.APROBADO), c: COLOR.APROBADO },
    { etiqueta: "Con observaciones", valor: String(r.conteo.PENDIENTE), detalle: pesos(r.montos.PENDIENTE), c: COLOR.PENDIENTE },
    { etiqueta: "Rechazados", valor: String(r.conteo.RECHAZADO), detalle: pesos(r.montos.RECHAZADO), c: ROJO },
    { etiqueta: "Con respuesta ERP", valor: String(r.conErp), detalle: pesos(r.montoErp), c: [37, 99, 235] },
  ];
  const kw = (ancho - 4 * 3) / 5;
  kpis.forEach((k, i) => {
    const x = M + i * (kw + 3);
    pdf.setDrawColor(...LINEA);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(x, y, kw, 22, 2, 2, "S");
    relleno(k.c);
    pdf.rect(x, y, kw, 1.2, "F");
    texto(k.etiqueta, x + 3, y + 6.5, { size: 7.5, c: GRIS });
    texto(k.valor, x + 3, y + 14, { size: 16, bold: true, c: k.c });
    texto(k.detalle, x + 3, y + 19, { size: 7.5, bold: true });
  });
  y += 28;

  const tasa = r.total ? Math.round(((r.conteo.APROBADO + r.conteo.PENDIENTE) / r.total) * 100) : 0;
  texto(`Tasa de envío al ERP: ${tasa}% de los documentos (${pesos(r.enviado)}). Retenido por errores: ${pesos(r.montos.RECHAZADO)}.`, M, y, { size: 8.5, c: GRIS });
  y += 9;

  // ── Distribucion por estado (barra apilada) ────────────────────────────────
  titulo("Distribución por estado", y);
  y += 5;
  let x = M;
  for (const e of ESTADOS) {
    const w = r.total ? (r.conteo[e] / r.total) * ancho : 0;
    if (w <= 0) continue;
    relleno(COLOR[e]);
    pdf.rect(x, y, w, 7, "F");
    if (w > 18) texto(`${Math.round((r.conteo[e] / r.total) * 100)}%`, x + w / 2, y + 4.8, { size: 8, bold: true, c: [255, 255, 255], align: "center" });
    x += w;
  }
  y += 12;
  ESTADOS.forEach((e, i) => {
    const lx = M + i * 62;
    relleno(COLOR[e]);
    pdf.circle(lx + 1.5, y - 1.2, 1.4, "F");
    texto(`${ETIQUETA_ESTADO[e]}: ${r.conteo[e]} doc. · ${pesos(r.montos[e])}`, lx + 4.5, y, { size: 8 });
  });
  y += 9;

  // ── Hallazgos por regla (barras horizontales) ──────────────────────────────
  const porRegla = new Map<string, { nombre: string; errores: number; avisos: number }>();
  for (const f of d.documentos)
    for (const h of d.hallazgos.get(f.nroFactura) ?? []) {
      const a = porRegla.get(h.regla.id) ?? { nombre: h.regla.nombre, errores: 0, avisos: 0 };
      if (h.nivel === "ERROR") a.errores++; else a.avisos++;
      porRegla.set(h.regla.id, a);
    }
  const reglas = [...porRegla.values()].sort((a, b) => b.errores + b.avisos - (a.errores + a.avisos));
  titulo("Hallazgos por tipo de regla", y);
  y += 6;
  if (reglas.length === 0) {
    texto("Sin errores ni advertencias en los documentos incluidos.", M, y, { size: 8.5, c: GRIS });
    y += 6;
  } else {
    const max = Math.max(...reglas.map((g) => g.errores + g.avisos));
    const etiquetaW = 52;
    const barraW = ancho - etiquetaW - 18;
    for (const g of reglas) {
      texto(g.nombre, M, y + 3.6, { size: 8 });
      const we = (g.errores / max) * barraW;
      const wa = (g.avisos / max) * barraW;
      relleno(FONDO);
      pdf.rect(M + etiquetaW, y, barraW, 5, "F");
      if (we > 0) { relleno(ROJO); pdf.rect(M + etiquetaW, y, we, 5, "F"); }
      if (wa > 0) { relleno(AMBAR); pdf.rect(M + etiquetaW + we, y, wa, 5, "F"); }
      texto(`${g.errores + g.avisos}`, M + etiquetaW + barraW + 3, y + 3.8, { size: 8, bold: true });
      y += 7;
    }
    relleno(ROJO); pdf.rect(M + etiquetaW, y, 3, 3, "F");
    texto("Errores", M + etiquetaW + 4.5, y + 2.6, { size: 7.5, c: GRIS });
    relleno(AMBAR); pdf.rect(M + etiquetaW + 22, y, 3, 3, "F");
    texto("Advertencias", M + etiquetaW + 26.5, y + 2.6, { size: 7.5, c: GRIS });
    y += 8;
  }

  // ── Tabla de documentos ────────────────────────────────────────────────────
  if (y > 230) { pdf.addPage(); y = 20; }
  titulo("Detalle de documentos", y + 2);
  autoTable(pdf, {
    startY: y + 6,
    margin: { left: M, right: M, top: 18, bottom: 16 },
    head: [["N.º", "Rendidor", "Fecha", "Importe", "Estado", "ERP", "Hallazgos"]],
    body: d.documentos.map((f) => {
      const hs = d.hallazgos.get(f.nroFactura) ?? [];
      const err = hs.filter((h) => h.nivel === "ERROR").length;
      return [
        f.nroFactura, f.nombreProveedor, fechaCorta(f.fechaFactura), pesos(f.importeFactura), ETIQUETA_ESTADO[f.estadoFlexfield],
        etiquetaErp(d.erp.get(f.nroFactura)?.estadoErp),
        hs.length ? `${err ? `${err} err.` : ""}${err && hs.length - err ? " · " : ""}${hs.length - err ? `${hs.length - err} adv.` : ""}` : "—",
      ];
    }),
    foot: [["", `${r.total} documentos`, "", pesos(r.monto), "", "", ""]],
    showFoot: "lastPage", // el total va una sola vez, al cierre de la tabla
    showHead: "everyPage",
    theme: "grid",
    styles: { font: "helvetica", fontSize: 7.8, cellPadding: 1.8, lineColor: LINEA, lineWidth: 0.2, textColor: TINTA },
    headStyles: { fillColor: ROJO, textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: FONDO, textColor: TINTA, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [252, 252, 253] },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 24 }, 2: { cellWidth: 20 }, 3: { halign: "right", cellWidth: 24 }, 4: { cellWidth: 27 }, 6: { cellWidth: 22 } },
    didParseCell: (c) => {
      if (c.section === "body" && c.column.index === 4) {
        const e = d.documentos[c.row.index]?.estadoFlexfield;
        if (e) { c.cell.styles.textColor = COLOR[e]; c.cell.styles.fontStyle = "bold"; }
      }
    },
  });

  // ── Detalle de hallazgos ───────────────────────────────────────────────────
  const conHallazgos = d.documentos.filter((f) => (d.hallazgos.get(f.nroFactura) ?? []).length > 0);
  if (conHallazgos.length > 0) {
    let yy = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    if (yy > 250) { pdf.addPage(); yy = 22; }
    titulo("Hallazgos por documento", yy);
    autoTable(pdf, {
      startY: yy + 4,
      margin: { left: M, right: M, top: 18, bottom: 16 },
      head: [["Documento", "Nivel", "Línea", "Regla", "Detalle del validador"]],
      body: conHallazgos.flatMap((f) => (d.hallazgos.get(f.nroFactura) ?? []).map((h) => [
        f.nroFactura, h.nivel === "ERROR" ? "Error" : "Advertencia", h.linea ? String(h.linea) : "Cabecera", h.regla.nombre, h.texto,
      ])),
      theme: "grid",
      styles: { font: "helvetica", fontSize: 7.6, cellPadding: 1.8, lineColor: LINEA, lineWidth: 0.2, textColor: TINTA, overflow: "linebreak" },
      headStyles: { fillColor: TINTA, textColor: [255, 255, 255], fontStyle: "bold" },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 24 }, 1: { cellWidth: 20 }, 2: { cellWidth: 15 }, 3: { cellWidth: 36 } },
      didParseCell: (c) => {
        if (c.section === "body" && c.column.index === 1) {
          c.cell.styles.textColor = c.cell.raw === "Error" ? ROJO : COLOR.PENDIENTE;
          c.cell.styles.fontStyle = "bold";
        }
      },
    });
  }

  // ── Encabezado corto y pie en todas las paginas ────────────────────────────
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    const H = pdf.internal.pageSize.getHeight();
    if (i > 1) {
      relleno(ROJO);
      pdf.rect(0, 0, W, 9, "F");
      texto("AUX ERP · Informe de rendiciones de gastos", M, 6, { size: 8, bold: true, c: [255, 255, 255] });
      texto(emision, W - M, 6, { size: 7.5, c: [255, 230, 233], align: "right" });
    }
    pdf.setDrawColor(...LINEA);
    pdf.line(M, H - 11, W - M, H - 11);
    texto("Proyecto de título · caso TVN · Datos ficticios", M, H - 6.5, { size: 7.5, c: GRIS });
    texto(`Página ${i} de ${paginas}`, W - M, H - 6.5, { size: 7.5, c: GRIS, align: "right" });
  }

  return pdf.output("arraybuffer");
}
