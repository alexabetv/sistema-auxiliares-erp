// /cambiar-clave — cambio de contraseña (obligatorio con una contraseña temporal).
import { FormEvent, useState } from "react";
import { useRouter } from "next/router";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import { CheckCircle2, Circle, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import AuxErpLogo from "@/components/ui/AuxErpLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { claveCumple, REQUISITOS_CLAVE } from "@/lib/requisitosClave";
import { cn } from "@/lib/utils";

export default function CambiarClave() {
  const router = useRouter();
  const { data: session, update } = useSession();
  const obligatoria = !!session?.user?.debeCambiarClave;
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ver, setVer] = useState(false);
  const [error, setError] = useState<{ campo?: string; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cumplidos = REQUISITOS_CLAVE.filter((r) => r.ok(nueva)).length;
  const coinciden = nueva.length > 0 && nueva === repetir;
  const listo = actual.length > 0 && claveCumple(nueva) && coinciden;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!listo) return;
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch("/api/cuenta/clave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actual, nueva }),
      });
      const datos = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError({ campo: datos.campo, texto: datos.error ?? "No se pudo cambiar la contraseña." });
        return;
      }
      await update(); // refresca la sesion (debeCambiarClave = false)
      toast.success("Contraseña actualizada");
      router.replace(session?.user?.role === "rendidor" ? "/portal" : "/admin");
    } finally {
      setEnviando(false);
    }
  };

  const tipo = ver ? "text" : "password";

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <form onSubmit={enviar} className="w-full max-w-md space-y-5 rounded-2xl border bg-white p-7 shadow-sm">
        <div className="flex flex-col items-center gap-3 text-center">
          <AuxErpLogo size="md" />
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{obligatoria ? "Crea tu contraseña" : "Cambiar contraseña"}</h1>
            <p className="text-sm text-slate-500">
              {obligatoria
                ? `Hola${session?.user?.name ? `, ${session.user.name.split(" ")[0]}` : ""}. Por seguridad, reemplaza la contraseña temporal que te entregó Contabilidad.`
                : "Ingresa tu contraseña actual y la nueva."}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="actual">{obligatoria ? "Contraseña temporal" : "Contraseña actual"}</Label>
          <Input id="actual" type={tipo} autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)}
            aria-invalid={error?.campo === "actual"} required />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="nueva">Nueva contraseña</Label>
            <button type="button" onClick={() => setVer((v) => !v)} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
              {ver ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {ver ? "Ocultar" : "Mostrar"}
            </button>
          </div>
          <Input id="nueva" type={tipo} autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)}
            aria-invalid={error?.campo === "nueva"} aria-describedby="requisitos" required />
          <div className="flex gap-1 pt-1" aria-hidden>
            {REQUISITOS_CLAVE.map((_, i) => (
              <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors",
                i < cumplidos ? (cumplidos === REQUISITOS_CLAVE.length ? "bg-green-500" : cumplidos >= 2 ? "bg-amber-400" : "bg-red-400") : "bg-slate-200")} />
            ))}
          </div>
          <ul id="requisitos" className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1">
            {REQUISITOS_CLAVE.map((r) => {
              const ok = r.ok(nueva);
              return (
                <li key={r.id} className={cn("flex items-center gap-1.5 text-xs", ok ? "text-green-700" : "text-slate-500")}>
                  {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />} {r.texto}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="repetir">Repite la nueva contraseña</Label>
          <Input id="repetir" type={tipo} autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} required
            aria-invalid={repetir.length > 0 && !coinciden} />
          {repetir.length > 0 && !coinciden && <p className="text-xs text-red-600">No coincide con la nueva contraseña.</p>}
        </div>

        {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error.texto}</p>}

        <Button type="submit" className="h-11 w-full gap-2 bg-red-600 text-base font-semibold text-white hover:bg-red-700" disabled={!listo || enviando}>
          <ShieldCheck className="h-4 w-4" /> {enviando ? "Guardando…" : "Guardar contraseña"}
        </Button>

        <div className="flex justify-between text-xs">
          {!obligatoria ? (
            <button type="button" onClick={() => router.back()} className="text-slate-500 hover:text-slate-800">← Volver</button>
          ) : <span />}
          <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className="text-slate-500 hover:text-red-600">Cerrar sesión</button>
        </div>
      </form>
    </div>
  );
}
