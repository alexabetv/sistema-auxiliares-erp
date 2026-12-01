// /portal/cuenta — "Mis datos": ficha del trabajador y la cuenta bancaria
// donde Tesoreria le devuelve lo que gasto de su bolsillo.
// La cuenta debe estar a nombre del propio trabajador (titular y RUT salen de
// su ficha). Una vez guardada solo se muestra enmascarada: el numero completo
// lo ve unicamente el administrador al hacer la transferencia.
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Building2, HandCoins, IdCard, Landmark, Lock, Mail, Pencil, ShieldCheck } from "lucide-react";
import PortalLayout from "@/layouts/PortalLayout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCarga } from "@/components/panel/Estados";
import FormularioBanco from "@/components/portal/FormularioBanco";
import type { DatosPortal } from "@/components/portal/modelo";
import { ETIQUETA_CUENTA } from "@/lib/fondosTipos";
import { enmascararRut } from "@/lib/rut";
import { fechaHora, pesos } from "@/lib/formato";

export default function MiCuenta() {
  const router = useRouter();
  const [datos, setDatos] = useState<DatosPortal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/portal/datos", { cache: "no-store" });
      if (res.status === 401) return router.replace("/");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? `El servidor respondió ${res.status}`);
      setDatos(d);
      setEditando(!d.banco);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [router]);
  useEffect(() => { cargar(); }, [cargar]);

  const t = datos?.trabajador;
  const debe = datos?.fondo.porReembolsar ?? 0;

  return (
    <PortalLayout title="Mis datos" subtitle="Tu ficha y la cuenta donde te devolvemos los gastos que pagaste de tu bolsillo.">
      {error && !datos ? (
        <div className="tarjeta"><ErrorCarga mensaje={error} onReintentar={cargar} /></div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          {/* Ficha */}
          <section className="tarjeta h-fit p-5">
            <h2 className="mb-3 flex items-center gap-2 font-display text-base font-extrabold text-neutral-900"><IdCard className="h-5 w-5 text-marca" /> Mi ficha</h2>
            {!t ? <Skeleton className="h-28 w-full" /> : (
              <dl className="space-y-2.5 text-sm">
                <Dato Icon={BadgeCheck} etiqueta="Nombre" valor={t.nombre} />
                <Dato Icon={IdCard} etiqueta="RUT" valor={<span className="font-mono">{enmascararRut(t.rut)}</span>} />
                <Dato Icon={Building2} etiqueta="Cargo y área" valor={`${t.cargo} · ${t.area}`} />
                <Dato Icon={Mail} etiqueta="Correo" valor={t.correo} />
              </dl>
            )}
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-[11px] leading-snug text-neutral-500">
              <Lock className="mt-px h-3.5 w-3.5 shrink-0" />
              Estos datos vienen del maestro de trabajadores. Si algo está mal, avisa a Contabilidad.
            </p>
            {debe > 0 && (
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
                <HandCoins className="h-5 w-5 shrink-0 text-sky-700" />
                <p className="text-sm text-sky-900">Tienes <strong>{pesos(debe)}</strong> por reembolsar.</p>
              </div>
            )}
          </section>

          {/* Cuenta bancaria */}
          <section className="tarjeta p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-neutral-900"><Landmark className="h-5 w-5 text-marca" /> Cuenta para reembolsos</h2>
              {datos?.banco && !editando && (
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditando(true)}><Pencil className="h-3.5 w-3.5" /> Cambiar</Button>
              )}
            </div>
            {!datos ? <Skeleton className="h-48 w-full" /> : editando ? (
              <FormularioBanco
                nombre={t!.nombre}
                inicial={datos.banco ? { banco: datos.banco.banco, tipoCuenta: datos.banco.tipoCuenta, correoAviso: datos.banco.correoAviso } : { correoAviso: t!.correo }}
                onCancelar={datos.banco ? () => setEditando(false) : undefined}
                onGuardado={(banco) => { setDatos({ ...datos, banco }); setEditando(false); }}
              />
            ) : datos.banco && (
              <div className="space-y-4">
                <div className="fondo-marca relative overflow-hidden rounded-2xl p-5 text-white shadow-lg shadow-red-900/15">
                  <div className="trama-lineas pointer-events-none absolute inset-0 opacity-60" />
                  <p className="relative text-xs font-semibold uppercase tracking-[0.15em] text-white/70">{datos.banco.banco}</p>
                  <p className="relative mt-3 font-mono text-2xl font-bold tracking-widest">{datos.banco.numeroCuenta}</p>
                  <div className="relative mt-3 flex justify-between text-xs text-white/80">
                    <span>{datos.banco.titular}</span>
                    <span>{ETIQUETA_CUENTA[datos.banco.tipoCuenta]}</span>
                  </div>
                </div>
                <p className="text-sm text-neutral-600">Aviso de transferencia a <strong>{datos.banco.correoAviso}</strong></p>
                <p className="text-[11px] text-neutral-400">Actualizada el {fechaHora(datos.banco.actualizadoEn)}</p>
              </div>
            )}
            <p className="mt-4 flex items-start gap-2 text-[11px] leading-snug text-neutral-400">
              <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0 text-green-600" />
              Por seguridad, la cuenta debe estar a tu nombre y el número completo solo lo ve Tesorería al transferirte. Ver la <Link href="/portal/politica#uso-datos" className="underline">política de uso de datos</Link>.
            </p>
          </section>
        </div>
      )}
    </PortalLayout>
  );
}

function Dato({ Icon, etiqueta, valor }: { Icon: typeof IdCard; etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
      <div className="min-w-0"><dt className="text-[11px] text-neutral-500">{etiqueta}</dt><dd className="truncate font-medium text-neutral-800">{valor}</dd></div>
    </div>
  );
}
