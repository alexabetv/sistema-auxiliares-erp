// /admin/usuarios — cuentas del panel y del portal (solo rol admin).
// Crear un rendidor: correo de la empresa + RUT; el resto de sus datos sale
// del maestro de trabajadores. La contraseña temporal se muestra una sola vez.
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck, Ban, CheckCircle2, Copy, Loader2, MoreHorizontal, RotateCcw, Search, ShieldAlert,
  UserPlus, UserRoundCheck, UserRoundX, Users,
} from "lucide-react";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Cargando, ErrorCarga, Insignia, SinDatos } from "@/components/panel/Estados";
import { formatearRut, normalizarRut, rutMientrasSeEscribe, rutValido } from "@/lib/rut";
import { cn } from "@/lib/utils";

interface Usuario {
  id: string;
  name: string;
  email: string;
  role: "admin" | "viewer" | "rendidor";
  rut: string | null;
  activo: boolean;
  debeCambiarClave: boolean;
  ultimoAcceso: string | null;
  createdAt: string;
  trabajador: { cargo: string; area: string; centroCosto: string } | null;
  _count: { rendiciones: number };
}
interface Trabajador {
  rut: string; nombre: string; correo: string; cargo: string; area: string; centroCosto: string;
  tieneCuenta: boolean; documentos: number;
}

const ROL = { admin: "Administrador", viewer: "Consulta", rendidor: "Rendidor" } as const;

function haceCuanto(iso: string | null) {
  if (!iso) return "Nunca";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "Ahora";
  if (min < 60) return `Hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.round(h / 24);
  return d < 30 ? `Hace ${d} día${d === 1 ? "" : "s"}` : new Date(iso).toLocaleDateString("es-CL");
}

export default function PaginaUsuarios() {
  const [datos, setDatos] = useState<{ usuarios: Usuario[]; dominio: string; trabajadoresSinCuenta: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [rol, setRol] = useState("TODOS");
  const [creando, setCreando] = useState(false);
  const [clave, setClave] = useState<{ nombre: string; correo: string; clave: string; nueva: boolean } | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/usuarios", { cache: "no-store" });
      if (!res.ok) throw new Error(`El servidor respondió ${res.status}`);
      setDatos(await res.json());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const usuarios = useMemo(() => datos?.usuarios ?? [], [datos]);
  const visibles = usuarios.filter((u) => {
    const q = buscar.trim().toLowerCase();
    const coincide = !q || u.name.toLowerCase().includes(q) || u.email.includes(q) || (u.rut ?? "").replace(/\D/g, "").includes(q.replace(/\D/g, "") || "§");
    return coincide && (rol === "TODOS" || u.role === rol);
  });

  const accion = async (u: Usuario, a: "activar" | "desactivar" | "restablecer") => {
    if (a === "desactivar" && !confirm(`¿Desactivar la cuenta de ${u.name}? No podrá ingresar hasta que la reactives.`)) return;
    if (a === "restablecer" && !confirm(`¿Generar una nueva contraseña temporal para ${u.name}? La actual dejará de funcionar.`)) return;
    const res = await fetch(`/api/usuarios/${u.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: a }),
    });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(r.error ?? "No se pudo completar la acción");
    if (a === "restablecer") setClave({ nombre: u.name, correo: u.email, clave: r.claveTemporal, nueva: false });
    else toast.success(a === "activar" ? `Cuenta de ${u.name} activada` : `Cuenta de ${u.name} desactivada`);
    cargar();
  };

  const rendidores = usuarios.filter((u) => u.role === "rendidor");
  const resumen = [
    { etiqueta: "Cuentas", valor: usuarios.length, Icon: Users, color: "text-slate-700" },
    { etiqueta: "Rendidores activos", valor: rendidores.filter((u) => u.activo).length, Icon: UserRoundCheck, color: "text-green-700" },
    { etiqueta: "Primer ingreso pendiente", valor: rendidores.filter((u) => u.debeCambiarClave).length, Icon: ShieldAlert, color: "text-amber-700" },
    { etiqueta: "Trabajadores sin cuenta", valor: datos?.trabajadoresSinCuenta ?? 0, Icon: UserPlus, color: "text-blue-700" },
  ];

  return (
    <AdminLayout
      title="Usuarios"
      subtitle="Cuentas del panel de Contabilidad y del portal de los trabajadores"
      actions={
        <Button className="gap-2 bg-red-600 text-white hover:bg-red-700" onClick={() => setCreando(true)}>
          <UserPlus className="h-4 w-4" /> Nueva cuenta de rendidor
        </Button>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {resumen.map((r) => (
          <div key={r.etiqueta} className="flex items-center gap-3 rounded-xl border bg-white p-3.5 shadow-sm">
            <span className="rounded-lg bg-slate-50 p-2"><r.Icon className={cn("h-5 w-5", r.color)} /></span>
            <div>
              <p className={cn("text-xl font-bold tabular-nums", r.color)}>{datos ? r.valor : "—"}</p>
              <p className="text-xs text-slate-500">{r.etiqueta}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-[240px] flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre, correo o RUT…" className="h-9 pl-9" aria-label="Buscar usuarios" />
          </div>
          <Select value={rol} onValueChange={setRol}>
            <SelectTrigger className="h-9 w-[170px]" aria-label="Filtrar por rol"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="TODOS">Todos los roles</SelectItem>
              <SelectItem value="rendidor">Rendidores</SelectItem>
              <SelectItem value="admin">Administradores</SelectItem>
              <SelectItem value="viewer">Consulta</SelectItem>
            </SelectContent>
          </Select>
          <span className="ml-auto text-xs text-slate-400">{visibles.length} de {usuarios.length} cuentas</span>
        </div>

        {error ? (
          <ErrorCarga mensaje={error} onReintentar={cargar} />
        ) : !datos ? (
          <Cargando filas={6} />
        ) : visibles.length === 0 ? (
          <SinDatos titulo="Ninguna cuenta coincide con la búsqueda" />
        ) : (
          <Table>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead>Usuario</TableHead><TableHead>Rol</TableHead><TableHead>RUT</TableHead>
                <TableHead>Cargo · Área</TableHead><TableHead>Estado</TableHead><TableHead>Último acceso</TableHead>
                <TableHead className="text-right">Enviadas</TableHead><TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibles.map((u) => (
                <TableRow key={u.id} className={cn(!u.activo && "opacity-60")}>
                  <TableCell>
                    <p className="font-medium text-slate-800">{u.name}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </TableCell>
                  <TableCell>
                    <Insignia color={u.role === "admin" ? "rojo" : u.role === "viewer" ? "gris" : "azul"}>{ROL[u.role]}</Insignia>
                  </TableCell>
                  <TableCell className="font-mono text-sm">{u.rut ? formatearRut(u.rut) : <span className="text-slate-300">—</span>}</TableCell>
                  <TableCell className="text-sm">
                    {u.trabajador ? (<><p>{u.trabajador.cargo}</p><p className="text-xs text-slate-500">{u.trabajador.area} · CeCo {u.trabajador.centroCosto}</p></>) : <span className="text-slate-300">—</span>}
                  </TableCell>
                  <TableCell>
                    {!u.activo ? <Insignia color="gris"><Ban className="h-3 w-3" />Desactivada</Insignia>
                      : u.debeCambiarClave ? <Insignia color="ambar"><ShieldAlert className="h-3 w-3" />Primer ingreso pendiente</Insignia>
                      : <Insignia color="verde"><BadgeCheck className="h-3 w-3" />Activa</Insignia>}
                  </TableCell>
                  <TableCell className="text-sm text-slate-500" title={u.ultimoAcceso ? new Date(u.ultimoAcceso).toLocaleString("es-CL") : undefined}>{haceCuanto(u.ultimoAcceso)}</TableCell>
                  <TableCell className="text-right tabular-nums">{u.role === "rendidor" ? u._count.rendiciones : "—"}</TableCell>
                  <TableCell>
                    {u.role === "rendidor" && (
                      <DropdownMenu>
                        <DropdownMenuTrigger className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`Acciones para ${u.name}`}>
                          <MoreHorizontal className="h-4 w-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => accion(u, "restablecer")}><RotateCcw className="h-4 w-4" /> Restablecer contraseña</DropdownMenuItem>
                          {u.activo
                            ? <DropdownMenuItem onSelect={() => accion(u, "desactivar")} className="text-red-600 focus:text-red-700"><UserRoundX className="h-4 w-4" /> Desactivar cuenta</DropdownMenuItem>
                            : <DropdownMenuItem onSelect={() => accion(u, "activar")}><UserRoundCheck className="h-4 w-4" /> Activar cuenta</DropdownMenuItem>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <NuevaCuenta
        abierta={creando}
        dominio={datos?.dominio ?? "demo.local"}
        onCerrar={() => setCreando(false)}
        onCreada={(c) => { setCreando(false); setClave({ ...c, nueva: true }); cargar(); }}
      />
      <ClaveTemporal datos={clave} onCerrar={() => setClave(null)} />
    </AdminLayout>
  );
}

function NuevaCuenta({ abierta, dominio, onCerrar, onCreada }: {
  abierta: boolean; dominio: string; onCerrar: () => void;
  onCreada: (c: { nombre: string; correo: string; clave: string }) => void;
}) {
  const [correo, setCorreo] = useState("");
  const [rut, setRut] = useState("");
  const [trabajador, setTrabajador] = useState<Trabajador | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<{ campo?: string; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (abierta) { setCorreo(""); setRut(""); setTrabajador(null); setAviso(null); setError(null); }
  }, [abierta]);

  const rutOk = rutValido(rut);
  // Al completar un RUT valido se busca al trabajador en el maestro
  useEffect(() => {
    setTrabajador(null);
    setAviso(null);
    if (!rutOk) return;
    const ctrl = new AbortController();
    setBuscando(true);
    fetch(`/api/trabajadores/${encodeURIComponent(normalizarRut(rut))}`, { signal: ctrl.signal })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (r.ok) {
          setTrabajador(d);
          setCorreo((c) => c || d.correo);
        } else setAviso(d.error ?? "No encontrado");
      })
      .catch(() => {})
      .finally(() => setBuscando(false));
    return () => ctrl.abort();
  }, [rut, rutOk]);

  const correoOk = correo.toLowerCase().trim().endsWith(`@${dominio}`);
  const correoCoincide = !trabajador || trabajador.correo === correo.toLowerCase().trim();
  const puede = rutOk && correoOk && !!trabajador && !trabajador.tieneCuenta && correoCoincide;

  const crear = async () => {
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch("/api/usuarios", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ correo, rut }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setError({ campo: d.campo, texto: d.error ?? "No se pudo crear la cuenta" });
      onCreada({ nombre: d.usuario.name, correo: d.usuario.email, clave: d.claveTemporal });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={abierta} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nueva cuenta de rendidor</DialogTitle>
          <DialogDescription>Ingresa el RUT y el correo de la empresa. Los demás datos se toman del maestro de trabajadores.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="rut">RUT del trabajador</Label>
            <div className="relative">
              <Input id="rut" value={rut} onChange={(e) => setRut(rutMientrasSeEscribe(e.target.value))} placeholder="12345678-9"
                className="pr-9 font-mono" inputMode="text" autoComplete="off" aria-invalid={rut.length > 7 && !rutOk} />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {buscando ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : rutOk ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : null}
              </span>
            </div>
            {rut.length > 7 && !rutOk && <p className="text-xs text-red-600">El dígito verificador no corresponde.</p>}
            {aviso && <p className="text-xs text-red-600">{aviso}</p>}
          </div>

          {trabajador && (
            <div className={cn("rounded-xl border p-4 animate-in fade-in slide-in-from-top-1", trabajador.tieneCuenta ? "border-amber-200 bg-amber-50" : "border-green-200 bg-green-50/60")}>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Maestro de trabajadores</p>
              <p className="mt-1 text-base font-semibold text-slate-900">{trabajador.nombre}</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-slate-500">Cargo</dt><dd>{trabajador.cargo}</dd>
                <dt className="text-slate-500">Área</dt><dd>{trabajador.area}</dd>
                <dt className="text-slate-500">Centro de costo</dt><dd className="font-mono">{trabajador.centroCosto}</dd>
                <dt className="text-slate-500">Documentos en el panel</dt><dd className="tabular-nums">{trabajador.documentos}</dd>
              </dl>
              {trabajador.tieneCuenta && <p className="mt-2 text-sm font-medium text-amber-800">Este trabajador ya tiene una cuenta.</p>}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="correo">Correo de la empresa</Label>
            <Input id="correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder={`nombre.apellido@${dominio}`}
              aria-invalid={(correo.length > 0 && !correoOk) || !correoCoincide || error?.campo === "correo"} />
            {correo.length > 0 && !correoOk && <p className="text-xs text-red-600">Debe terminar en @{dominio}.</p>}
            {correoOk && !correoCoincide && <p className="text-xs text-red-600">No coincide con el correo del maestro ({trabajador?.correo}).</p>}
          </div>

          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error.texto}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
            <Button className="gap-2 bg-red-600 text-white hover:bg-red-700" disabled={!puede || enviando} onClick={crear}>
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Crear cuenta
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ClaveTemporal({ datos, onCerrar }: { datos: { nombre: string; correo: string; clave: string; nueva: boolean } | null; onCerrar: () => void }) {
  const [copiada, setCopiada] = useState(false);
  useEffect(() => setCopiada(false), [datos]);
  const copiar = async () => {
    if (!datos) return;
    try {
      await navigator.clipboard.writeText(datos.clave);
      setCopiada(true);
    } catch {
      toast.error("No se pudo copiar; selecciónala y cópiala a mano");
    }
  };
  return (
    <Dialog open={!!datos} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-green-600" />{datos?.nueva ? "Cuenta creada" : "Contraseña restablecida"}</DialogTitle>
          <DialogDescription>
            Entrega a <strong>{datos?.nombre}</strong> esta contraseña temporal. Por seguridad <strong>no se volverá a mostrar</strong>; al ingresar deberá crear una propia.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-lg border bg-slate-50 p-3 text-sm">
            <p className="text-xs text-slate-500">Correo</p>
            <p className="font-medium">{datos?.correo}</p>
          </div>
          <div className="flex items-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-white p-3">
            <code className="flex-1 select-all font-mono text-lg font-semibold tracking-wider text-slate-900">{datos?.clave}</code>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={copiar}>
              {copiada ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />} {copiada ? "Copiada" : "Copiar"}
            </Button>
          </div>
          <Button className="w-full" onClick={onCerrar}>Listo, ya la entregué</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
