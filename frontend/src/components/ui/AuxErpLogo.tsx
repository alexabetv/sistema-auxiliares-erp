import { cn } from "@/lib/utils";

// Logotipo de texto del panel. Usa los colores del tema (--primary y
// --primary-foreground de globals.css), igual que botones y encabezados.
const TAMANOS = {
  sm: "text-sm",
  md: "text-2xl",
  lg: "text-4xl",
};

export default function AuxErpLogo({
  size = "lg",
  className,
}: {
  size?: keyof typeof TAMANOS;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-[0.3em] font-bold tracking-tight select-none",
        TAMANOS[size],
        className,
      )}
      aria-label="AUX ERP"
    >
      <span className="rounded-md bg-primary px-[0.35em] py-[0.1em] text-primary-foreground">
        AUX
      </span>
      <span className="text-primary">ERP</span>
    </div>
  );
}
