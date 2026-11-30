import { useEffect, useRef, useState } from "react";

/**
 * Numero que se anima hasta su valor (desde el valor anterior, no desde cero,
 * para que un cambio de saldo "corra" hacia el nuevo monto). Sin animacion si
 * el usuario prefiere menos movimiento.
 */
export function useConteo(valor: number, ms = 900) {
  const [v, setV] = useState(0);
  const desde = useRef(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      desde.current = valor;
      setV(valor);
      return;
    }
    const inicio = desde.current;
    let f = 0;
    const t0 = performance.now();
    const paso = (t: number) => {
      const p = Math.min((t - t0) / ms, 1);
      const actual = Math.round(inicio + (valor - inicio) * (1 - (1 - p) ** 3));
      desde.current = actual;
      setV(actual);
      if (p < 1) f = requestAnimationFrame(paso);
    };
    f = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(f);
  }, [valor, ms]);
  return v;
}
