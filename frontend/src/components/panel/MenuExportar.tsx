// Menu "Exportar": CSV de documentos, CSV de hallazgos e informe PDF.
// Siempre exporta lo que se ve con los filtros actuales.
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Download, FileSpreadsheet, FileText, ListTree, Loader2 } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DatosExportacion, exportarCsvDocumentos, exportarCsvHallazgos, exportarPdf } from "@/lib/exportar";
import { cn } from "@/lib/utils";

export default function MenuExportar({ datos, className }: { datos: () => DatosExportacion; className?: string }) {
  const [generando, setGenerando] = useState(false);

  const pdf = async () => {
    const d = datos();
    if (d.documentos.length === 0) return toast.warning("No hay documentos para el informe con estos filtros");
    setGenerando(true);
    try {
      await exportarPdf(d);
      toast.success("Informe PDF descargado", { description: `${d.documentos.length} documento(s)${d.filtros.length ? " con los filtros aplicados" : ""}.` });
    } catch (e) {
      toast.error("No se pudo generar el PDF", { description: (e as Error).message });
    } finally {
      setGenerando(false);
    }
  };
  const csvDocs = () => {
    const d = datos();
    if (d.documentos.length === 0) return toast.warning("No hay documentos para exportar con estos filtros");
    toast.success(`CSV con ${exportarCsvDocumentos(d)} documento(s) descargado`);
  };
  const csvHall = () => {
    const n = exportarCsvHallazgos(datos());
    if (n === 0) toast.info("Los documentos filtrados no tienen hallazgos; el CSV quedó solo con encabezados");
    else toast.success(`CSV con ${n} hallazgo(s) descargado`);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn("inline-flex h-9 items-center gap-2 rounded-lg border border-red-200 bg-white px-3 text-sm font-semibold text-marca shadow-xs transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-200 disabled:opacity-60", className)}
        disabled={generando}
      >
        {generando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {generando ? "Generando…" : "Exportar"}
        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        <DropdownMenuLabel className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Exporta lo que ves con los filtros actuales</DropdownMenuLabel>
        <DropdownMenuItem onSelect={pdf} className="items-start gap-3 rounded-lg p-2.5">
          <span className="fondo-marca flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"><FileText className="h-4 w-4" /></span>
          <span>
            <span className="block text-sm font-semibold">Informe PDF</span>
            <span className="block text-xs text-neutral-500">Resumen, gráficos, documentos y hallazgos, listo para imprimir o enviar.</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={csvDocs} className="items-start gap-3 rounded-lg p-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-700"><FileSpreadsheet className="h-4 w-4" /></span>
          <span>
            <span className="block text-sm font-semibold">Documentos (CSV)</span>
            <span className="block text-xs text-neutral-500">Un documento por fila con estado, ERP y reglas incumplidas. Abre en Excel.</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={csvHall} className="items-start gap-3 rounded-lg p-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><ListTree className="h-4 w-4" /></span>
          <span>
            <span className="block text-sm font-semibold">Hallazgos (CSV)</span>
            <span className="block text-xs text-neutral-500">Un error o advertencia por fila, con su línea y regla.</span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
