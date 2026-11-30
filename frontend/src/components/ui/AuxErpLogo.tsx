import { cn } from "@/lib/utils";

// Logotipo de texto. "color": recuadro rojo + texto oscuro (sobre blanco).
// "blanco": recuadro blanco con letras rojas + texto blanco (sobre rojo).
const TAMANOS = {
  sm: "text-sm",
  md: "text-2xl",
  lg: "text-4xl",
  xl: "text-6xl",
};

export default function AuxErpLogo({
  size = "lg",
  variante = "color",
  className,
}: {
  size?: keyof typeof TAMANOS;
  variante?: "color" | "blanco";
  className?: string;
}) {
  const blanco = variante === "blanco";
  return (
    <div
      className={cn(
        "flex select-none items-center justify-center gap-[0.28em] font-display font-black tracking-tight",
        TAMANOS[size],
        className,
      )}
      aria-label="AUX ERP"
    >
      <span
        className={cn(
          "rounded-[0.22em] px-[0.32em] py-[0.12em] leading-none shadow-sm",
          blanco ? "bg-white text-marca" : "bg-marca text-white",
        )}
      >
        AUX
      </span>
      <span className={cn("leading-none", blanco ? "text-white" : "text-neutral-900")}>ERP</span>
    </div>
  );
}
