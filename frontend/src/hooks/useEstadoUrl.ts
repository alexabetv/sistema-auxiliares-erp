// Estado del panel guardado en la URL (?estado=RECHAZADO&regla=fechas&doc=REND-1003...).
// Asi un filtro o un documento abierto se puede compartir con un enlace, y
// recargar la pagina no pierde la vista. Usa router.replace (sin recargar).
import { useRouter } from "next/router";
import { useCallback, useEffect, useMemo, useRef } from "react";

export type EstadoUrl = Record<string, string | undefined>;

export function useEstadoUrl<T extends EstadoUrl>(porDefecto: T) {
  const router = useRouter();
  // Cambios ya pedidos pero que el router aun no aplica. Sin esto, dos cambios
  // seguidos (clic en un grafico y enseguida "x") se pisaban: el segundo se
  // calculaba sobre la URL vieja y revertia el primero.
  const pendiente = useRef<Record<string, string> | null>(null);

  useEffect(() => {
    pendiente.current = null; // el router ya refleja la URL actual
  }, [router.asPath]);

  const valores = useMemo(() => {
    const v = { ...porDefecto };
    const fuente = { ...router.query, ...(pendiente.current ?? {}) };
    for (const k of Object.keys(porDefecto)) {
      const q = fuente[k];
      if (typeof q === "string" && q !== "") (v as EstadoUrl)[k] = q;
    }
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query]);

  const cambiar = useCallback(
    (entrada: Partial<T> | ((actual: T) => Partial<T>)) => {
      const actual: Record<string, string> = {};
      for (const [k, v] of Object.entries(router.query)) if (typeof v === "string") actual[k] = v;
      const base = { ...actual, ...(pendiente.current ?? {}) };
      // Con una funcion, el cambio se calcula sobre la URL mas reciente
      const vigente = { ...porDefecto } as T;
      for (const k of Object.keys(porDefecto)) if (base[k]) (vigente as EstadoUrl)[k] = base[k];
      const cambios = typeof entrada === "function" ? entrada(vigente) : entrada;
      const query: Record<string, string> = {};
      for (const [k, v] of Object.entries({ ...base, ...cambios })) {
        // Solo se escriben los valores distintos del valor por defecto
        if (typeof v === "string" && v !== "" && v !== (porDefecto as EstadoUrl)[k]) query[k] = v;
      }
      pendiente.current = { ...query };
      // las claves que se quitaron tambien deben quedar "pendientes" como vacias
      for (const k of Object.keys(base)) if (!(k in query)) pendiente.current[k] = "";
      router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [router],
  );

  return [valores, cambiar, router.isReady] as const;
}
