// Formulario de la cuenta bancaria del trabajador, para reembolsarle lo que
// pague de su bolsillo. Se usa en /portal/cuenta y al enviar una rendicion.
// La cuenta debe estar a su nombre: titular y RUT los pone el servidor
// (PUT /api/portal/banco), que responde con el numero enmascarado.
import { useState } from "react";
import { toast } from "sonner";
import { Landmark, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BANCOS, ETIQUETA_CUENTA, TipoCuentaBancaria } from "@/lib/fondosTipos";
import { cn } from "@/lib/utils";
import type { BancoPortal } from "./modelo";

const TIPOS = Object.entries(ETIQUETA_CUENTA) as [TipoCuentaBancaria, string][];

export default function FormularioBanco({ nombre, inicial, onCancelar, onGuardado }: {
  nombre: string;
  inicial: { banco?: string; tipoCuenta?: TipoCuentaBancaria; correoAviso?: string };
  onCancelar?: () => void;
  onGuardado: (b: BancoPortal) => void;
}) {
  const [banco, setBanco] = useState(inicial.banco ?? "");
  const [tipoCuenta, setTipoCuenta] = useState<TipoCuentaBancaria | "">(inicial.tipoCuenta ?? "");
  const [numero, setNumero] = useState("");
  const [repetir, setRepetir] = useState("");
  const [correo, setCorreo] = useState(inicial.correoAviso ?? "");
  const [confirma, setConfirma] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problema = !banco ? "Elige tu banco."
    : !tipoCuenta ? "Elige el tipo de cuenta."
    : !/^\d{4,20}$/.test(numero) ? "El número de cuenta debe tener entre 4 y 20 dígitos."
    : numero !== repetir ? "Los números de cuenta no coinciden."
    : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim()) ? "Ingresa un correo válido."
    : !confirma ? "Confirma que la cuenta está a tu nombre." : null;

  const guardar = async () => {
    if (problema) { setError(problema); return; }
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/banco", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ banco, tipoCuenta, numeroCuenta: numero, correoAviso: correo, confirmaTitular: confirma }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(d.error ?? "No se pudo guardar."); return; }
      toast.success("Cuenta guardada", { description: `${d.banco} ${d.numeroCuenta}` });
      onGuardado(d);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Banco</Label>
          <Select value={banco} onValueChange={setBanco}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Elige tu banco" /></SelectTrigger>
            <SelectContent>{BANCOS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Tipo de cuenta</Label>
          <Select value={tipoCuenta} onValueChange={(v) => setTipoCuenta(v as TipoCuentaBancaria)}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Elige el tipo" /></SelectTrigger>
            <SelectContent>{TIPOS.map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="numero">Número de cuenta</Label>
          <Input id="numero" inputMode="numeric" autoComplete="off" className="font-mono" value={numero}
            onChange={(e) => setNumero(e.target.value.replace(/\D/g, "").slice(0, 20))} placeholder="Solo números" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="repetir">Repite el número</Label>
          <Input id="repetir" inputMode="numeric" autoComplete="off" className={cn("font-mono", repetir && repetir !== numero && "border-red-300")} value={repetir}
            onChange={(e) => setRepetir(e.target.value.replace(/\D/g, "").slice(0, 20))} onPaste={(e) => e.preventDefault()} placeholder="Para evitar errores" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="correo">Correo para el aviso de transferencia</Label>
        <Input id="correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} />
      </div>
      <div className="rounded-xl border bg-neutral-50 p-3 text-sm text-neutral-600">
        Titular: <strong className="text-neutral-800">{nombre}</strong> <span className="text-xs text-neutral-400">(se toma de tu ficha)</span>
      </div>
      <label className={cn("flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors", confirma ? "border-green-300 bg-green-50" : "hover:bg-neutral-50")}>
        <Checkbox checked={confirma} onCheckedChange={(c) => setConfirma(c === true)} className="mt-0.5" />
        <span className="text-sm text-neutral-700">Confirmo que esta cuenta está a mi nombre y autorizo a Tesorería a depositar en ella mis reembolsos.</span>
      </label>
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        {onCancelar && <Button variant="ghost" onClick={onCancelar}>Cancelar</Button>}
        <Button className="fondo-marca gap-1.5 text-white shadow-md shadow-red-200" onClick={guardar} disabled={guardando}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />} Guardar cuenta
        </Button>
      </div>
    </div>
  );
}
