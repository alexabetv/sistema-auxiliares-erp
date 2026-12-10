// "Mi área": presupuesto del area del trabajador, cuanto ya se repartio, la
// reserva de emergencia y la parte que le toca a el. Solo totales: el portal
// nunca muestra montos ni datos de otros trabajadores.
import { Building2, Siren, Users } from "lucide-react";
import { useConteo } from "@/hooks/useConteo";
import { pesos } from "@/lib/formato";
import type { AreaPortal, FondoPortal } from "./modelo";

export default function MiArea({ area, fondo }: { area: AreaPortal; fondo: FondoPortal }) {
  const pctRepartido = area.presupuesto > 0 ? Math.min((area.asignado / area.presupuesto) * 100, 100) : 0;
  const pctMio = area.presupuesto > 0 ? Math.min((fondo.asignado / area.presupuesto) * 100, pctRepartido) : 0;
  const pctEmergencia = area.fondoEmergencia > 0 ? Math.min((area.emergenciaEntregada / area.fondoEmergencia) * 100, 100) : 0;
  const pctEmergenciaMia = area.fondoEmergencia > 0 ? Math.min((fondo.emergencia / area.fondoEmergencia) * 100, pctEmergencia) : 0;
  const presupuesto = useConteo(area.presupuesto, 900);
  const reserva = useConteo(area.fondoEmergencia, 900);

  return (
    <section className="tarjeta p-5" aria-label={`Montos del área ${area.nombre}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-neutral-900">
            <Building2 className="h-5 w-5 text-marca" /> Mi área: {area.nombre}
          </h2>
          <p className="flex items-center gap-1.5 text-xs text-neutral-500"><Users className="h-3.5 w-3.5" /> {area.trabajadores === 1 ? "Eres la única persona del área con este fondo" : `${area.trabajadores} trabajadores comparten estos fondos`}</p>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <p className="text-[11px] font-medium text-neutral-500">Presupuesto del período</p>
          <p className="font-display text-2xl font-black tabular-nums text-neutral-900">{pesos(presupuesto)}</p>
          <Barra total={pctRepartido} mia={pctMio} color="var(--marca)" claro="#ffc2ca" />
          <div className="mt-1.5 flex justify-between text-[11px] text-neutral-500">
            <span>Repartido <strong className="tabular-nums text-neutral-800">{pesos(area.asignado)}</strong></span>
            <span>Tu parte <strong className="tabular-nums text-marca">{pesos(fondo.asignado)}</strong></span>
          </div>
        </div>

        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500"><Siren className="h-3.5 w-3.5 text-violet-500" /> Reserva de emergencia</p>
          <p className="font-display text-2xl font-black tabular-nums text-neutral-900">{pesos(reserva)}</p>
          <Barra total={pctEmergencia} mia={pctEmergenciaMia} color="#7c3aed" claro="#ddd6fe" />
          <div className="mt-1.5 flex justify-between text-[11px] text-neutral-500">
            <span>Entregado <strong className="tabular-nums text-neutral-800">{pesos(area.emergenciaEntregada)}</strong></span>
            <span>A ti <strong className="tabular-nums text-violet-700">{pesos(fondo.emergencia)}</strong></span>
          </div>
          <p className="mt-2 text-[11px] leading-snug text-neutral-400">
            Para imprevistos del trabajo. Si necesitas un fondo de emergencia, pídelo a tu jefatura: Contabilidad lo asigna desde esta reserva.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Barra de uso: claro = total entregado del area, fuerte = la parte del trabajador */
function Barra({ total, mia, color, claro }: { total: number; mia: number; color: string; claro: string }) {
  return (
    <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-neutral-100">
      <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700" style={{ width: `${total}%`, background: claro }} />
      <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700" style={{ width: `${mia}%`, background: color }} />
    </div>
  );
}
