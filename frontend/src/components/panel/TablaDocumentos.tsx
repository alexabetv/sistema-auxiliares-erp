// Tabla de documentos: columnas ordenables, paginacion, fila activa
// (navegacion con teclado) y resaltado de documentos que cambiaron.
import { useEffect, useRef } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Hallazgo } from "@/lib/reglas";
import { fecha, pesos } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { InsigniaErp, InsigniaEstado } from "./Insignias";
import { Factura, RespuestaERP } from "./tipos";

export type ColumnaOrden = "nro" | "rendidor" | "fecha" | "importe" | "estado" | "hallazgos";
export type Direccion = "asc" | "desc";

export default function TablaDocumentos({
  filas,
  totalFiltradas,
  pagina,
  paginas,
  porPagina,
  onPagina,
  onPorPagina,
  orden,
  direccion,
  onOrden,
  hallazgosPorDoc,
  erpPorDoc,
  esAdmin,
  seleccion,
  onSeleccion,
  activo,
  abierto,
  onActivo,
  onAbrir,
  destacados,
}: {
  filas: Factura[];
  totalFiltradas: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  onPagina: (p: number) => void;
  onPorPagina: (n: number) => void;
  orden: ColumnaOrden;
  direccion: Direccion;
  onOrden: (c: ColumnaOrden) => void;
  hallazgosPorDoc: Map<string, Hallazgo[]>;
  erpPorDoc: Map<string, RespuestaERP>;
  esAdmin: boolean;
  seleccion: string[];
  onSeleccion: (s: string[]) => void;
  activo: string | null;
  abierto: string | null;
  onActivo: (nro: string) => void;
  onAbrir: (nro: string) => void;
  destacados: Set<string>;
}) {
  const cuerpo = useRef<HTMLTableSectionElement>(null);

  // La fila activa siempre visible al navegar con el teclado
  useEffect(() => {
    if (!activo) return;
    cuerpo.current?.querySelector<HTMLElement>(`[data-nro="${CSS.escape(activo)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activo]);

  const todasPagina = filas.length > 0 && filas.every((f) => seleccion.includes(f.nroFactura));

  const Encabezado = ({ col, children, derecha }: { col: ColumnaOrden; children: React.ReactNode; derecha?: boolean }) => {
    const activoCol = orden === col;
    const Icono = !activoCol ? ArrowUpDown : direccion === "asc" ? ArrowUp : ArrowDown;
    return (
      <TableHead aria-sort={activoCol ? (direccion === "asc" ? "ascending" : "descending") : "none"} className={cn(derecha && "text-right")}>
        <button
          onClick={() => onOrden(col)}
          className={cn("-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-slate-200/60 hover:text-slate-900", activoCol && "text-slate-900", derecha && "flex-row-reverse")}
        >
          {children}
          <Icono className={cn("h-3.5 w-3.5", activoCol ? "text-red-600" : "text-slate-300")} />
        </button>
      </TableHead>
    );
  };

  return (
    <>
      <Table>
        <TableHeader className="sticky top-0 z-[1] bg-slate-50">
          <TableRow>
            {esAdmin && (
              <TableHead className="w-10">
                <Checkbox
                  checked={todasPagina}
                  onCheckedChange={(c) => {
                    const nros = filas.map((f) => f.nroFactura);
                    onSeleccion(c ? [...new Set([...seleccion, ...nros])] : seleccion.filter((n) => !nros.includes(n)));
                  }}
                  aria-label="Seleccionar los documentos de esta página"
                />
              </TableHead>
            )}
            <Encabezado col="nro">Documento</Encabezado>
            <Encabezado col="rendidor">Rendidor</Encabezado>
            <Encabezado col="fecha">Fecha</Encabezado>
            <Encabezado col="importe" derecha>Importe</Encabezado>
            <Encabezado col="estado">Estado</Encabezado>
            <Encabezado col="hallazgos">Hallazgos</Encabezado>
            <TableHead>ERP</TableHead>
            <TableHead className="w-8" />
          </TableRow>
        </TableHeader>
        <TableBody ref={cuerpo}>
          {filas.map((f) => {
            const hs = hallazgosPorDoc.get(f.nroFactura) ?? [];
            const errores = hs.filter((h) => h.nivel === "ERROR");
            const advertencias = hs.filter((h) => h.nivel === "ADVERTENCIA");
            const sel = seleccion.includes(f.nroFactura);
            const esActivo = activo === f.nroFactura;
            return (
              <TableRow
                key={f.nroFactura}
                data-nro={f.nroFactura}
                onClick={() => { onActivo(f.nroFactura); onAbrir(f.nroFactura); }}
                aria-selected={esActivo}
                className={cn(
                  "group cursor-pointer",
                  sel && "bg-red-50/60",
                  abierto === f.nroFactura && "bg-slate-100",
                  esActivo && "shadow-[inset_3px_0_0_#dc2626]",
                  destacados.has(f.nroFactura) && "animate-pulse bg-blue-50",
                )}
              >
                {esAdmin && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={sel}
                      onCheckedChange={(c) => onSeleccion(c ? [...seleccion, f.nroFactura] : seleccion.filter((n) => n !== f.nroFactura))}
                      aria-label={`Seleccionar ${f.nroFactura}`}
                    />
                  </TableCell>
                )}
                <TableCell className="font-mono text-sm font-medium">{f.nroFactura}</TableCell>
                <TableCell className="max-w-[200px] truncate text-sm" title={f.nombreProveedor}>{f.nombreProveedor}</TableCell>
                <TableCell className="text-sm text-slate-500">{fecha(f.fechaFactura)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{pesos(f.importeFactura)}</TableCell>
                <TableCell><InsigniaEstado estado={f.estadoFlexfield} /></TableCell>
                <TableCell>
                  <div className="flex gap-1 text-xs">
                    {errores.length > 0 && <ResumenHallazgos clase="bg-red-100 text-red-700" etiqueta="err." lista={errores} />}
                    {advertencias.length > 0 && <ResumenHallazgos clase="bg-amber-100 text-amber-700" etiqueta="adv." lista={advertencias} />}
                    {hs.length === 0 && <span className="text-slate-300">—</span>}
                  </div>
                </TableCell>
                <TableCell><InsigniaErp estado={erpPorDoc.get(f.nroFactura)?.estadoErp} /></TableCell>
                <TableCell><ChevronRight className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" /></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {/* Pie: paginacion */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-slate-50 px-4 py-2 text-xs text-slate-500">
        <span>
          {totalFiltradas === 0 ? "0" : `${(pagina - 1) * porPagina + 1}–${Math.min(pagina * porPagina, totalFiltradas)}`} de {totalFiltradas} documentos
          {seleccion.length > 0 && ` · ${seleccion.length} seleccionado(s)`}
        </span>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2">
            Filas por página
            <Select value={String(porPagina)} onValueChange={(v) => onPorPagina(Number(v))}>
              <SelectTrigger className="h-7 w-[72px] bg-white text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[10, 15, 25, 50, 100].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <span className="tabular-nums">Página {pagina} de {paginas}</span>
          <div className="flex gap-1">
            <BotonPagina etiqueta="Primera página" onClick={() => onPagina(1)} disabled={pagina <= 1}><ChevronsLeft className="h-3.5 w-3.5" /></BotonPagina>
            <BotonPagina etiqueta="Página anterior" onClick={() => onPagina(pagina - 1)} disabled={pagina <= 1}><ChevronLeft className="h-3.5 w-3.5" /></BotonPagina>
            <BotonPagina etiqueta="Página siguiente" onClick={() => onPagina(pagina + 1)} disabled={pagina >= paginas}><ChevronRight className="h-3.5 w-3.5" /></BotonPagina>
            <BotonPagina etiqueta="Última página" onClick={() => onPagina(paginas)} disabled={pagina >= paginas}><ChevronsRight className="h-3.5 w-3.5" /></BotonPagina>
          </div>
        </div>
      </div>
    </>
  );
}

function BotonPagina({ etiqueta, children, ...p }: { etiqueta: string; children: React.ReactNode; onClick: () => void; disabled: boolean }) {
  return (
    <Button variant="outline" size="icon" className="h-7 w-7 bg-white" aria-label={etiqueta} title={etiqueta} {...p}>
      {children}
    </Button>
  );
}

function ResumenHallazgos({ clase, etiqueta, lista }: { clase: string; etiqueta: string; lista: Hallazgo[] }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("cursor-help rounded px-1.5 py-0.5 font-semibold", clase)}>{lista.length} {etiqueta}</span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs">
        <ul className="space-y-0.5 text-xs">
          {lista.slice(0, 5).map((h, i) => <li key={i}>• {h.linea !== null ? `Línea ${h.linea}: ` : ""}{h.texto}</li>)}
          {lista.length > 5 && <li>… y {lista.length - 5} más</li>}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}
