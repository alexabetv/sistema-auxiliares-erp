// Estados comunes de las vistas: cargando, sin datos y error.
import { ReactNode } from "react";
import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function Cargando({ filas = 5, className }: { filas?: number; className?: string }) {
  return (
    <div className={cn("space-y-2 p-4", className)} role="status" aria-label="Cargando">
      {Array.from({ length: filas }).map((_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

export function SinDatos({ titulo, children, className }: { titulo: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
      <Inbox className="h-8 w-8 text-slate-300" />
      <p className="text-sm font-medium text-slate-600">{titulo}</p>
      {children && <div className="max-w-md text-xs text-slate-400">{children}</div>}
    </div>
  );
}

export function ErrorCarga({ mensaje, onReintentar, className }: { mensaje: string; onReintentar?: () => void; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-10 text-center", className)} role="alert">
      <AlertTriangle className="h-8 w-8 text-red-400" />
      <div>
        <p className="text-sm font-medium text-slate-700">No se pudieron cargar los datos</p>
        <p className="text-xs text-slate-400">{mensaje}</p>
      </div>
      {onReintentar && (
        <Button variant="outline" size="sm" className="gap-1.5" onClick={onReintentar}>
          <RefreshCw className="h-3.5 w-3.5" /> Reintentar
        </Button>
      )}
    </div>
  );
}

const ESTILO_INSIGNIA = {
  verde: "bg-green-100 text-green-700 border-green-200",
  ambar: "bg-amber-100 text-amber-700 border-amber-200",
  rojo: "bg-red-100 text-red-700 border-red-200",
  azul: "bg-blue-100 text-blue-700 border-blue-200",
  gris: "bg-slate-100 text-slate-600 border-slate-200",
};

export function Insignia({ color, children, className }: { color: keyof typeof ESTILO_INSIGNIA; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold", ESTILO_INSIGNIA[color], className)}>
      {children}
    </span>
  );
}
