// src/pages/index.tsx — Login (usuario/contraseña vía NextAuth + Prisma).
// A la izquierda, presentacion de la plataforma sobre fondo rojo; a la
// derecha, el formulario. El selector de perfil solo cambia los textos de
// ayuda: el rol real sale de la cuenta y el middleware lleva a cada uno a su
// seccion (panel /admin o portal /portal).
import Head from "next/head";
import { useState, FormEvent, KeyboardEvent } from "react";
import { useRouter } from "next/router";
import { signIn } from "next-auth/react";
import {
  ArrowRight, BadgeCheck, Briefcase, Eye, EyeOff, Loader2, Lock, Mail, PiggyBank, ShieldCheck, UserRound, Workflow,
} from "lucide-react";
import AuxErpLogo from "@/components/ui/AuxErpLogo";
import { cn } from "@/lib/utils";

type Perfil = "contabilidad" | "trabajador";

const PERFILES: Record<Perfil, { titulo: string; ayuda: string; ejemplo: string; Icon: typeof Briefcase }> = {
  contabilidad: {
    titulo: "Contabilidad",
    ayuda: "Revisa la validación, responde al ERP y administra los fondos de cada área.",
    ejemplo: "admin.alexabet@demo.local",
    Icon: Briefcase,
  },
  trabajador: {
    titulo: "Trabajador",
    ayuda: "Ingresa tus rendiciones, revisa si fueron aprobadas y controla tu saldo.",
    ejemplo: "nombre.apellido@demo.local",
    Icon: UserRound,
  },
};

const PUNTOS = [
  { Icon: Workflow, titulo: "Validación automática", texto: "Cada gasto se revisa contra las reglas contables antes de llegar al ERP." },
  { Icon: PiggyBank, titulo: "Fondos por área", texto: "El área asigna un monto y el saldo se descuenta con cada rendición aprobada." },
  { Icon: ShieldCheck, titulo: "Acceso por rol", texto: "Contabilidad y trabajadores ven solo lo que les corresponde." },
];

export default function Login() {
  const router = useRouter();
  const [perfil, setPerfil] = useState<Perfil>("trabajador");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ver, setVer] = useState(false);
  const [mayus, setMayus] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCargando(true);
    setError(null);

    const res = await signIn("credentials", { redirect: false, email, password });

    if (res?.error) {
      setCargando(false);
      setError(
        res.error === "CuentaDesactivada"
          ? "Tu cuenta está desactivada. Pide al administrador que la reactive."
          : "Correo o contraseña incorrectos.",
      );
      return;
    }

    // Solo rutas internas (evita redirecciones a otros sitios). El middleware
    // lleva a cada rol a su seccion: panel (/admin) o portal (/portal).
    const destino = router.query.callbackUrl as string | undefined;
    router.push(destino && destino.startsWith("/") && !destino.startsWith("//") ? destino : "/admin");
  };

  const revisarMayus = (e: KeyboardEvent<HTMLInputElement>) => setMayus(e.getModifierState?.("CapsLock") ?? false);
  const P = PERFILES[perfil];

  return (
    <div className="flex min-h-screen flex-col bg-white lg:flex-row">
      <Head><title>Iniciar sesión · AUX ERP</title></Head>

      {/* ── Presentacion ─────────────────────────────────────────── */}
      <section className="fondo-marca relative overflow-hidden text-white lg:flex lg:w-[54%] lg:flex-col">
        <div className="trama-lineas pointer-events-none absolute inset-0" />
        {/* Formas que flotan */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 animate-flotar rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-96 w-96 animate-flotar rounded-full bg-black/20 blur-3xl [animation-delay:-4s]" />
        <div className="pointer-events-none absolute right-16 top-1/2 hidden h-40 w-40 animate-flotar rounded-[2.5rem] border border-white/20 [animation-delay:-2s] lg:block" />

        <div className="relative flex items-center justify-between px-6 py-5 lg:px-12 lg:py-8">
          <AuxErpLogo size="md" variante="blanco" />
          <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold ring-1 ring-white/25 backdrop-blur">
            Entorno de demostración
          </span>
        </div>

        <div className="relative px-6 pb-8 lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:px-12 lg:pb-12">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.25em] text-white/70">Rendiciones de gastos</p>
          <h1 className="max-w-xl font-display text-3xl font-black leading-[1.05] sm:text-4xl lg:text-6xl">
            Cada peso rendido,<br className="hidden sm:block" /> claro y bajo control.
          </h1>
          <p className="mt-4 max-w-lg text-sm text-white/80 lg:text-base">
            Desde el gasto del trabajador hasta el asiento en el ERP, con validación contable y saldo del fondo en tiempo real.
          </p>

          {/* Tarjeta de ejemplo: saldo de un fondo */}
          <div className="mt-8 hidden max-w-md rounded-3xl bg-white/95 p-5 text-neutral-900 shadow-2xl shadow-black/25 ring-1 ring-white/40 backdrop-blur lg:block">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-500">Saldo disponible · Área Producción</span>
              <span className="flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700"><BadgeCheck className="h-3.5 w-3.5" /> Al día</span>
            </div>
            <p className="mt-1 font-display text-3xl font-black tabular-nums text-marca">$494.910</p>
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-neutral-100">
              <span className="h-full w-[57%] origin-left animate-in slide-in-from-left duration-1000 bg-marca" />
              <span className="h-full w-[12%] bg-amber-400" />
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-neutral-500">
              <span>Usado 57%</span><span>En revisión 12%</span><span>Asignado $1.300.000</span>
            </div>
          </div>

          <ul className="mt-8 hidden gap-4 sm:grid sm:grid-cols-3 lg:max-w-2xl">
            {PUNTOS.map(({ Icon, titulo, texto }, i) => (
              <li key={titulo} className="animate-subir rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm" style={{ animationDelay: `${150 + i * 120}ms` }}>
                <Icon className="h-5 w-5" />
                <p className="mt-2 text-sm font-bold">{titulo}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/75">{texto}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Formulario ───────────────────────────────────────────── */}
      <section className="relative flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <form onSubmit={handleSubmit} className="w-full max-w-md animate-subir space-y-6">
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-neutral-900">Iniciar sesión</h2>
            <p className="mt-1 text-sm text-neutral-500">Ingresa con el correo de la empresa.</p>
          </div>

          {/* Perfil */}
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-neutral-100 p-1" role="tablist" aria-label="¿Cómo ingresas?">
            {(Object.keys(PERFILES) as Perfil[]).map((k) => {
              const { titulo, Icon } = PERFILES[k];
              const activo = perfil === k;
              return (
                <button key={k} type="button" role="tab" aria-selected={activo} onClick={() => setPerfil(k)}
                  className={cn("flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all",
                    activo ? "bg-white text-marca shadow-md shadow-black/5" : "text-neutral-500 hover:text-neutral-800")}>
                  <Icon className="h-4 w-4" /> {titulo}
                </button>
              );
            })}
          </div>
          <p key={perfil} className="-mt-3 animate-in fade-in text-xs text-neutral-500 duration-300">{P.ayuda}</p>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-neutral-800">Correo</span>
              <span className="group relative block">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 transition-colors group-focus-within:text-marca" />
                <input id="email" type="email" autoComplete="email" required value={email} placeholder={P.ejemplo}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 w-full rounded-xl border border-input bg-white pl-10 pr-3 text-sm outline-none transition-all placeholder:text-neutral-400 focus:border-marca focus:ring-4 focus:ring-red-100" />
              </span>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-neutral-800">Contraseña</span>
              <span className="group relative block">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 transition-colors group-focus-within:text-marca" />
                <input id="password" type={ver ? "text" : "password"} autoComplete="current-password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} onKeyUp={revisarMayus} onKeyDown={revisarMayus}
                  className="h-12 w-full rounded-xl border border-input bg-white pl-10 pr-11 text-sm outline-none transition-all focus:border-marca focus:ring-4 focus:ring-red-100" />
                <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700">
                  {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
              {mayus && <span className="block text-xs font-medium text-amber-700">Mayúsculas activadas</span>}
            </label>
          </div>

          {error && (
            <p className="animate-in fade-in slide-in-from-top-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={cargando}
            className="con-brillo fondo-marca group flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-bold text-white shadow-lg shadow-red-200 transition-all hover:shadow-xl hover:shadow-red-300 active:scale-[0.99] disabled:opacity-70">
            {cargando ? <><Loader2 className="h-5 w-5 animate-spin" /> Ingresando…</> : <>Ingresar <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" /></>}
          </button>

          <p className="text-center text-xs text-neutral-400">
            {perfil === "trabajador"
              ? "¿Primer ingreso? Usa la contraseña temporal que te entregó Contabilidad; te pediremos cambiarla."
              : "Las cuentas de los trabajadores se crean desde el menú Usuarios del panel."}
          </p>

          <footer className="border-t pt-4 text-center text-[11px] text-neutral-400">
            © {new Date().getFullYear()} Proyecto de título · Empresa Demo S.A. · Datos ficticios
          </footer>
        </form>
      </section>
    </div>
  );
}
