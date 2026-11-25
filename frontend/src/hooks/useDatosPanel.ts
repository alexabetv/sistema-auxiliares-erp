// Carga de los cuatro conjuntos de datos del panel. Cada uno tiene su propio
// estado (cargando / error / listo). Las recargas "silenciosas" (boton
// Actualizar, actualizacion automatica) conservan los datos en pantalla
// mientras llegan los nuevos, para que la vista no parpadee.
import { useCallback, useRef, useState } from "react";
import type { Carga, ControlETL, ErrorETL, Factura, RespuestaERP } from "@/components/panel/tipos";

async function obtener<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 401) throw new Error("La sesión expiró. Vuelve a iniciar sesión.");
  if (!res.ok) throw new Error(`El servidor respondió ${res.status} en ${url}`);
  return res.json();
}

function useCarga<T>(url: string) {
  const [carga, setCarga] = useState<Carga<T>>({ estado: "cargando" });
  const [recargando, setRecargando] = useState(false);
  const ultimo = useRef<T | null>(null);

  const cargar = useCallback(
    async (silencioso = false): Promise<T | null> => {
      if (silencioso && ultimo.current !== null) setRecargando(true);
      else setCarga({ estado: "cargando" });
      try {
        const datos = await obtener<T>(url);
        ultimo.current = datos;
        setCarga({ estado: "listo", datos });
        return datos;
      } catch (e) {
        // En una recarga silenciosa que falla se conservan los datos anteriores
        if (!(silencioso && ultimo.current !== null)) setCarga({ estado: "error", mensaje: (e as Error).message });
        throw e;
      } finally {
        setRecargando(false);
      }
    },
    [url],
  );
  return { carga, cargar, recargando };
}

export interface CambiosDetectados {
  nuevos: string[];
  cambiados: string[];
}

export function useDatosPanel() {
  const facturas = useCarga<Factura[]>("/api/facturas");
  const errores = useCarga<ErrorETL[]>("/api/errores");
  const respuestas = useCarga<RespuestaERP[]>("/api/respuestas");
  const control = useCarga<ControlETL[]>("/api/control");
  const [actualizado, setActualizado] = useState<Date | null>(null);
  const firmaAnterior = useRef<Map<string, string> | null>(null);

  // Devuelve que documentos son nuevos o cambiaron de estado/importe
  const cargarTodo = useCallback(
    async (silencioso = false): Promise<CambiosDetectados | null> => {
      const [f] = await Promise.allSettled([
        facturas.cargar(silencioso),
        errores.cargar(silencioso),
        respuestas.cargar(silencioso),
        control.cargar(silencioso),
      ]);
      setActualizado(new Date());
      if (f.status !== "fulfilled" || !f.value) return null;

      const firma = new Map(f.value.map((x) => [x.nroFactura, `${x.estadoFlexfield}|${x.importeFactura}|${x.descripcionEstado}`]));
      const antes = firmaAnterior.current;
      firmaAnterior.current = firma;
      if (!antes) return null;
      const nuevos: string[] = [];
      const cambiados: string[] = [];
      for (const [nro, v] of firma) {
        if (!antes.has(nro)) nuevos.push(nro);
        else if (antes.get(nro) !== v) cambiados.push(nro);
      }
      return { nuevos, cambiados };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [facturas.cargar, errores.cargar, respuestas.cargar, control.cargar],
  );

  return {
    facturas: facturas.carga,
    errores: errores.carga,
    respuestas: respuestas.carga,
    control: control.carga,
    recargar: {
      facturas: () => facturas.cargar(true).catch(() => null),
      errores: () => errores.cargar().catch(() => null),
      respuestas: () => respuestas.cargar().catch(() => null),
      control: () => control.cargar().catch(() => null),
    },
    recargando: facturas.recargando || errores.recargando || respuestas.recargando || control.recargando,
    cargarTodo,
    actualizado,
  };
}
