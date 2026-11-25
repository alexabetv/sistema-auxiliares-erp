// Pestanas "Errores" y "Respuestas del ERP".
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { enlacePolitica, interpretarMotivo, REGLAS } from "@/lib/reglas";
import { fecha, fechaHora } from "@/lib/formato";
import { Cargando, ErrorCarga, SinDatos } from "./Estados";
import { ETIQUETA_ERP, InsigniaErp, InsigniaNivel } from "./Insignias";
import { Carga, ErrorETL, RespuestaERP } from "./tipos";

export function TablaErrores({
  carga,
  onReintentar,
  onVer,
}: {
  carga: Carga<ErrorETL[]>;
  onReintentar: () => void;
  onVer: (nro: string) => void;
}) {
  const [regla, setRegla] = useState("TODAS");
  const [nivel, setNivel] = useState("TODOS");
  const filas = useMemo(
    () => (carga.estado === "listo" ? carga.datos.map((e) => ({ e, h: interpretarMotivo(e.motivo) })) : []),
    [carga],
  );
  const visibles = filas.filter(({ h }) => (regla === "TODAS" || h.regla.id === regla) && (nivel === "TODOS" || h.nivel === nivel));

  if (carga.estado === "cargando") return <Cargando />;
  if (carga.estado === "error") return <ErrorCarga mensaje={carga.mensaje} onReintentar={onReintentar} />;
  if (filas.length === 0) return <SinDatos titulo="No hay errores registrados">Ejecuta el ETL para validar documentos.</SinDatos>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Select value={regla} onValueChange={setRegla}>
          <SelectTrigger className="h-9 w-[220px]" aria-label="Filtrar por regla"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="TODAS">Todas las reglas</SelectItem>
            {REGLAS.map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={nivel} onValueChange={setNivel}>
          <SelectTrigger className="h-9 w-[170px]" aria-label="Filtrar por nivel"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="TODOS">Errores y advertencias</SelectItem>
            <SelectItem value="ERROR">Solo errores</SelectItem>
            <SelectItem value="ADVERTENCIA">Solo advertencias</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto text-xs text-slate-400">{visibles.length} de {filas.length} hallazgos</span>
      </div>
      {visibles.length === 0 ? (
        <SinDatos titulo="Ningún hallazgo coincide con los filtros" />
      ) : (
        <Table>
          <TableHeader className="bg-slate-50">
            <TableRow>
              <TableHead>Documento</TableHead><TableHead>Nivel</TableHead><TableHead>Regla</TableHead>
              <TableHead>Motivo</TableHead><TableHead>Fecha</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.map(({ e, h }, i) => (
              <TableRow key={e.id ?? i}>
                <TableCell>
                  <button onClick={() => onVer(e.nroFactura)} className="font-mono text-sm font-medium text-slate-800 hover:text-red-700 hover:underline">{e.nroFactura}</button>
                </TableCell>
                <TableCell><InsigniaNivel nivel={h.nivel} /></TableCell>
                <TableCell>
                  <Link href={enlacePolitica(h.regla.seccion)} className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-red-700 hover:underline">
                    <BookOpen className="h-3 w-3" />{h.regla.nombre}
                  </Link>
                </TableCell>
                <TableCell className="max-w-[420px] whitespace-normal text-sm">
                  {h.linea !== null && <span className="mr-1 text-xs text-slate-400">Línea {h.linea}:</span>}{h.texto}
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-slate-500">{fecha(e.fecha)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export function TablaRespuestas({
  carga,
  onReintentar,
  onVer,
}: {
  carga: Carga<RespuestaERP[]>;
  onReintentar: () => void;
  onVer: (nro: string) => void;
}) {
  const [estado, setEstado] = useState("TODOS");
  if (carga.estado === "cargando") return <Cargando />;
  if (carga.estado === "error") return <ErrorCarga mensaje={carga.mensaje} onReintentar={onReintentar} />;
  const filas = carga.datos;
  if (filas.length === 0) return <SinDatos titulo="Aún no hay respuestas del ERP">Las respuestas llegan en los archivos .out después de cada envío.</SinDatos>;
  const estados = [...new Set(filas.map((r) => r.estadoErp))];
  const visibles = filas.filter((r) => estado === "TODOS" || r.estadoErp === estado);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Select value={estado} onValueChange={setEstado}>
          <SelectTrigger className="h-9 w-[220px]" aria-label="Filtrar por estado del ERP"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="TODOS">Todos los estados</SelectItem>
            {estados.map((e) => <SelectItem key={e} value={e}>{ETIQUETA_ERP[e] ?? e}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="ml-auto text-xs text-slate-400">{visibles.length} de {filas.length} respuestas</span>
      </div>
      <Table>
        <TableHeader className="bg-slate-50">
          <TableRow><TableHead>Documento</TableHead><TableHead>Estado en el ERP</TableHead><TableHead>Fecha de respuesta</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {visibles.map((r, i) => (
            <TableRow key={r.id ?? i}>
              <TableCell>
                <button onClick={() => onVer(r.nroFactura)} className="font-mono text-sm font-medium text-slate-800 hover:text-red-700 hover:underline">{r.nroFactura}</button>
              </TableCell>
              <TableCell><InsigniaErp estado={r.estadoErp} /></TableCell>
              <TableCell className="text-sm text-slate-500">{fechaHora(r.fechaRespuesta)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
