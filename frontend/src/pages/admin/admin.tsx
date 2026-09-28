"use client";

// src/pages/admin/index.tsx — VERSION MAQUETA (sin backend)
import { useState } from "react";
import AdminLayout from "@/layouts/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  LayoutDashboard,
  FileText,
  Users,
  Activity,
  User,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  UserPlus,
  ShieldCheck,
  History,
} from "lucide-react";

// ---------------------------------------------------------------------------
// TIPOS
// ---------------------------------------------------------------------------
type Tab = "facturas" | "usuarios" | "auditoria";

interface Factura {
  nro_factura: string;
  nombre_proveedor: string;
  importe_factura: number;
  fecha_documento: string;
  estado_flexfield: "PENDIENTE" | "APROBADO" | "RECHAZADO";
  advertencia_flexfield: string | null;
}

interface AdminUser {
  id: string;
  nombre: string;
  email: string;
  role: "admin" | "viewer";
  ultimo_acceso: string | null;
  activo: boolean;
}

interface Auditoria {
  id: string;
  fecha: string;
  admin_id: string;
  nro_factura: string;
  accion: "APROBAR" | "RECHAZAR";
  motivo: string | null;
  ip_address: string;
}

// ---------------------------------------------------------------------------
// DATOS MOCK
// ---------------------------------------------------------------------------
const FACTURAS_MOCK: Factura[] = [
  { nro_factura: "F-2024-001", nombre_proveedor: "Distribuidora El Norte Ltda.", importe_factura: 1250000, fecha_documento: "2024-11-01", estado_flexfield: "PENDIENTE", advertencia_flexfield: null },
  { nro_factura: "F-2024-002", nombre_proveedor: "Servicios Técnicos SpA", importe_factura: 380500, fecha_documento: "2024-11-03", estado_flexfield: "PENDIENTE", advertencia_flexfield: "Monto superior al límite habitual" },
  { nro_factura: "F-2024-003", nombre_proveedor: "Papelería Central S.A.", importe_factura: 95000, fecha_documento: "2024-11-05", estado_flexfield: "PENDIENTE", advertencia_flexfield: null },
  { nro_factura: "F-2024-004", nombre_proveedor: "Logística Express Chile", importe_factura: 2100000, fecha_documento: "2024-11-06", estado_flexfield: "PENDIENTE", advertencia_flexfield: "Proveedor nuevo sin historial" },
  { nro_factura: "F-2024-005", nombre_proveedor: "Consultora Digitel Ltda.", importe_factura: 540000, fecha_documento: "2024-11-07", estado_flexfield: "PENDIENTE", advertencia_flexfield: null },
];

const USUARIOS_MOCK: AdminUser[] = [
  { id: "u1", nombre: "María González", email: "mgonzalez@tvn.cl", role: "admin", ultimo_acceso: "2024-11-08T09:15:00", activo: true },
  { id: "u2", nombre: "Carlos Rivas", email: "crivas@tvn.cl", role: "viewer", ultimo_acceso: "2024-11-07T14:30:00", activo: true },
  { id: "u3", nombre: "Ana Pérez", email: "aperez@tvn.cl", role: "viewer", ultimo_acceso: null, activo: false },
  { id: "u4", nombre: "Jorge Muñoz", email: "jmunoz@tvn.cl", role: "admin", ultimo_acceso: "2024-11-06T11:00:00", activo: true },
];

const AUDITORIA_MOCK: Auditoria[] = [
  { id: "a1", fecha: "2024-11-07T16:20:00", admin_id: "mgonzalez@tvn.cl", nro_factura: "F-2024-099", accion: "APROBAR", motivo: null, ip_address: "192.168.1.10" },
  { id: "a2", fecha: "2024-11-07T15:05:00", admin_id: "jmunoz@tvn.cl", nro_factura: "F-2024-098", accion: "RECHAZAR", motivo: "Factura duplicada del mes anterior", ip_address: "192.168.1.22" },
  { id: "a3", fecha: "2024-11-06T10:30:00", admin_id: "mgonzalez@tvn.cl", nro_factura: "F-2024-097", accion: "APROBAR", motivo: null, ip_address: "192.168.1.10" },
  { id: "a4", fecha: "2024-11-05T09:00:00", admin_id: "jmunoz@tvn.cl", nro_factura: "F-2024-096", accion: "RECHAZAR", motivo: "Proveedor no autorizado", ip_address: "192.168.1.22" },
];

const SESSION_MOCK = { email: "mgonzalez@tvn.cl" };

// ---------------------------------------------------------------------------
// COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------------
export default function AdminPage() {
  const [tab, setTab] = useState<Tab>("facturas");

  // --- FACTURAS ---
  const [facturas, setFacturas] = useState<Factura[]>(FACTURAS_MOCK);
  const [seleccionadas, setSeleccionadas] = useState<Set<string>>(new Set());
  const [loadingFacturas, setLoadingFacturas] = useState(false);

  // --- MODAL RECHAZO ---
  const [modalRechazoOpen, setModalRechazoOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [procesando, setProcesando] = useState(false);

  // --- USUARIOS ---
  const [usuarios, setUsuarios] = useState<AdminUser[]>(USUARIOS_MOCK);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoEmail, setNuevoEmail] = useState("");
  const [nuevoRol, setNuevoRol] = useState<"admin" | "viewer">("viewer");

  // --- AUDITORÍA ---
  const [auditoria, setAuditoria] = useState<Auditoria[]>(AUDITORIA_MOCK);

  // ---------------------------------------------------------------------------
  // FACTURAS — selección
  // ---------------------------------------------------------------------------
  const toggleFactura = (nro: string) => {
    const nueva = new Set(seleccionadas);
    nueva.has(nro) ? nueva.delete(nro) : nueva.add(nro);
    setSeleccionadas(nueva);
  };

  const toggleTodas = () =>
    setSeleccionadas(
      seleccionadas.size === facturas.length
        ? new Set()
        : new Set(facturas.map((f) => f.nro_factura))
    );

  // ---------------------------------------------------------------------------
  // FACTURAS — aprobar / rechazar (mock: solo actualiza estado local)
  // ---------------------------------------------------------------------------
  const simularRecarga = (fn: () => void) => {
    setLoadingFacturas(true);
    setTimeout(() => { fn(); setLoadingFacturas(false); }, 600);
  };

  const procesar = (accion: "APROBAR" | "RECHAZAR") => {
    if (seleccionadas.size === 0) { toast.error("Selecciona al menos una factura"); return; }
    if (accion === "RECHAZAR" && !motivo.trim()) { toast.error("El motivo es obligatorio"); return; }

    setProcesando(true);
    setTimeout(() => {
      const nuevoEstado = accion === "APROBAR" ? "APROBADO" : "RECHAZADO";
      const nuevasAudit: Auditoria[] = Array.from(seleccionadas).map((nro, i) => ({
        id: `mock-${Date.now()}-${i}`,
        fecha: new Date().toISOString(),
        admin_id: SESSION_MOCK.email,
        nro_factura: nro,
        accion: accion === "APROBAR" ? "APROBAR" : "RECHAZAR",
        motivo: accion === "RECHAZAR" ? motivo : null,
        ip_address: "192.168.1.10",
      }));

      setFacturas((prev) =>
        prev.map((f) =>
          seleccionadas.has(f.nro_factura)
            ? { ...f, estado_flexfield: nuevoEstado as any }
            : f
        )
      );
      setAuditoria((prev) => [...nuevasAudit, ...prev]);
      setSeleccionadas(new Set());
      setModalRechazoOpen(false);
      setMotivo("");
      setProcesando(false);
      toast.success(
        accion === "APROBAR"
          ? `${nuevasAudit.length} factura(s) aprobada(s)`
          : `${nuevasAudit.length} factura(s) rechazada(s)`
      );
    }, 700);
  };

  const cargarFacturas = () => {
    simularRecarga(() => {
      setFacturas(FACTURAS_MOCK);
      setSeleccionadas(new Set());
      toast.success("Facturas actualizadas");
    });
  };

  // ---------------------------------------------------------------------------
  // USUARIOS — agregar y toggle activo (mock local)
  // ---------------------------------------------------------------------------
  const agregarUsuario = () => {
    if (!nuevoNombre.trim() || !nuevoEmail.trim()) {
      toast.error("Nombre y email son obligatorios");
      return;
    }
    const nuevo: AdminUser = {
      id: `u${Date.now()}`,
      nombre: nuevoNombre,
      email: nuevoEmail,
      role: nuevoRol,
      ultimo_acceso: null,
      activo: true,
    };
    setUsuarios((prev) => [...prev, nuevo]);
    setNuevoNombre("");
    setNuevoEmail("");
    setNuevoRol("viewer");
    toast.success("Usuario agregado (maqueta)");
  };

  const toggleActivoUsuario = (id: string, activo: boolean) => {
    setUsuarios((prev) =>
      prev.map((u) => (u.id === id ? { ...u, activo: !activo } : u))
    );
    toast.success(!activo ? "Usuario activado" : "Usuario desactivado");
  };

  // ---------------------------------------------------------------------------
  // HELPERS UI
  // ---------------------------------------------------------------------------
  const fmt = (n: number) =>
    n?.toLocaleString("es-CL", { minimumFractionDigits: 0 }) ?? "—";

  const pillEstado = (estado: string) => {
    const map: Record<string, string> = {
      APROBADO: "bg-green-100 text-green-800",
      RECHAZADO: "bg-red-100 text-red-800",
      PENDIENTE: "bg-yellow-100 text-yellow-800",
    };
    return (
      <span
        className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 w-fit ${
          map[estado] ?? "bg-gray-100 text-gray-700"
        }`}
      >
        {estado === "APROBADO" && <CheckCircle2 size={14} className="text-green-700" />}
        {estado === "RECHAZADO" && <XCircle size={14} className="text-red-700" />}
        {estado === "PENDIENTE" && <AlertCircle size={14} className="text-yellow-700" />}
        {estado}
      </span>
    );
  };

  const cambiarTab = (t: Tab) => setTab(t);

  const pendientesCount = facturas.filter((f) => f.estado_flexfield === "PENDIENTE").length;

  // ---------------------------------------------------------------------------
  // RENDER
  // ---------------------------------------------------------------------------
  return (
    <AdminLayout title="Administración">
      <div className="min-h-screen bg-gray-50 p-6 space-y-6">

        {/* HEADER */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg shadow-sm">
              <LayoutDashboard size={28} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Panel de Administración</h1>
              <p className="text-sm text-gray-500">
                Sesión:{" "}
                <span className="font-medium">{SESSION_MOCK.email}</span>
                <span className="ml-2 text-xs text-yellow-600 font-semibold">[MAQUETA]</span>
              </p>
            </div>
          </div>
          {pendientesCount > 0 && (
            <div className="flex items-center gap-2 bg-red-600 text-white text-sm font-bold px-3 py-1.5 rounded-full shadow-sm animate-pulse">
              <AlertCircle size={18} className="text-white" />
              <span>
                {pendientesCount} pendiente{pendientesCount > 1 ? "s" : ""}
              </span>
            </div>
          )}
        </div>

        {/* TABS */}
        <div className="border-b flex gap-6">
          {[
            { key: "facturas", label: `Facturas (${facturas.length})`, icon: FileText, color: "text-blue-600" },
            { key: "usuarios", label: "Usuarios", icon: Users, color: "text-purple-600" },
            { key: "auditoria", label: "Auditoría", icon: Activity, color: "text-green-600" },
          ].map(({ key, label, icon: Icon, color }) => (
            <button
              key={key}
              onClick={() => cambiarTab(key as Tab)}
              className={`pb-3 px-1 text-sm font-medium transition-colors flex items-center gap-2 ${
                tab === key
                  ? "border-b-2 border-blue-600 text-blue-600"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              <Icon size={20} className={tab === key ? color : "text-gray-400"} />
              {label}
            </button>
          ))}
        </div>

        {/* TAB: FACTURAS */}
        {tab === "facturas" && (
          <div className="space-y-4">
            {seleccionadas.size > 0 && (
              <Card className="border-blue-200 bg-blue-50 shadow-sm">
                <CardContent className="pt-4 pb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-blue-800">
                    <CheckCircle2 size={20} className="text-blue-600" />
                    <span className="text-sm font-medium">
                      {seleccionadas.size} factura{seleccionadas.size > 1 ? "s" : ""} seleccionada
                      {seleccionadas.size > 1 ? "s" : ""}
                    </span>
                  </div>
                  <div className="flex gap-3">
                    <Button
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 text-white gap-2"
                      onClick={() => procesar("APROBAR")}
                      disabled={procesando}
                    >
                      <CheckCircle2 size={16} className="text-white" /> Aprobar
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-2"
                      onClick={() => setModalRechazoOpen(true)}
                      disabled={procesando}
                    >
                      <XCircle size={16} className="text-white" /> Rechazar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between border-b pb-4">
                <div className="flex items-center gap-2">
                  <FileText size={20} className="text-blue-600" />
                  <CardTitle className="text-base">Facturas Pendientes</CardTitle>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={cargarFacturas}
                  disabled={loadingFacturas}
                >
                  <RefreshCw
                    size={14}
                    className={loadingFacturas ? "animate-spin text-gray-500" : "text-gray-500"}
                  />
                  Actualizar
                </Button>
              </CardHeader>
              <CardContent className="pt-4">
                {loadingFacturas ? (
                  <div className="flex flex-col items-center py-12 text-gray-400 gap-2">
                    <RefreshCw className="animate-spin text-gray-400" size={24} />
                    <p>Cargando facturas...</p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={facturas.length > 0 && seleccionadas.size === facturas.length}
                            onCheckedChange={toggleTodas}
                          />
                        </TableHead>
                        <TableHead>Nro Factura</TableHead>
                        <TableHead>Proveedor</TableHead>
                        <TableHead className="text-right">Importe</TableHead>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Advertencia</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {facturas.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-10 text-gray-400">
                            <div className="flex flex-col items-center gap-2">
                              <CheckCircle2 size={32} className="text-green-500 opacity-50" />
                              <span>No hay facturas pendientes</span>
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : (
                        facturas.map((f) => (
                          <TableRow key={f.nro_factura} className="hover:bg-gray-50">
                            <TableCell>
                              <Checkbox
                                checked={seleccionadas.has(f.nro_factura)}
                                onCheckedChange={() => toggleFactura(f.nro_factura)}
                              />
                            </TableCell>
                            <TableCell className="font-mono font-medium">{f.nro_factura}</TableCell>
                            <TableCell className="max-w-[180px] truncate" title={f.nombre_proveedor}>
                              {f.nombre_proveedor}
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              ${fmt(f.importe_factura)}
                            </TableCell>
                            <TableCell className="text-sm text-gray-500">
                              {f.fecha_documento
                                ? new Date(f.fecha_documento).toLocaleDateString("es-CL")
                                : "—"}
                            </TableCell>
                            <TableCell>{pillEstado(f.estado_flexfield)}</TableCell>
                            <TableCell
                              className="text-sm text-gray-400 max-w-[200px] truncate"
                              title={f.advertencia_flexfield ?? ""}
                            >
                              {f.advertencia_flexfield || "—"}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB: USUARIOS */}
        {tab === "usuarios" && (
          <div className="space-y-4">
            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center gap-2 border-b pb-4">
                <UserPlus size={20} className="text-purple-600" />
                <CardTitle className="text-base">Agregar Usuario</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <div className="flex flex-wrap gap-3 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="nombre">Nombre</Label>
                    <Input
                      id="nombre"
                      value={nuevoNombre}
                      onChange={(e) => setNuevoNombre(e.target.value)}
                      placeholder="Nombre completo"
                      className="w-48"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={nuevoEmail}
                      onChange={(e) => setNuevoEmail(e.target.value)}
                      placeholder="correo@tvn.cl"
                      className="w-56"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rol">Rol</Label>
                    <select
                      id="rol"
                      value={nuevoRol}
                      onChange={(e) => setNuevoRol(e.target.value as "admin" | "viewer")}
                      className="border rounded-md px-3 py-2 text-sm bg-white h-10 w-44"
                    >
                      <option value="viewer">Viewer (solo lectura)</option>
                      <option value="admin">Admin (aprobar/rechazar)</option>
                    </select>
                  </div>
                  <Button className="gap-2" onClick={agregarUsuario}>
                    <UserPlus size={16} className="text-white" /> Agregar
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center gap-2 border-b pb-4">
                <Users size={20} className="text-purple-600" />
                <CardTitle className="text-base">Usuarios del Sistema</CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nombre</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Rol</TableHead>
                      <TableHead>Último acceso</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {usuarios.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-medium">{u.nombre}</TableCell>
                        <TableCell className="text-sm text-gray-500">{u.email}</TableCell>
                        <TableCell>
                          <span
                            className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 w-fit ${
                              u.role === "admin"
                                ? "bg-purple-100 text-purple-800"
                                : "bg-gray-100 text-gray-700"
                            }`}
                          >
                            {u.role === "admin" ? (
                              <ShieldCheck size={14} className="text-purple-700" />
                            ) : (
                              <User size={14} className="text-gray-700" />
                            )}
                            {u.role}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-gray-400">
                          {u.ultimo_acceso
                            ? new Date(u.ultimo_acceso).toLocaleString("es-CL")
                            : "Nunca"}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`px-2 py-1 rounded text-xs font-semibold ${
                              u.activo ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"
                            }`}
                          >
                            {u.activo ? "Activo" : "Inactivo"}
                          </span>
                        </TableCell>
                        <TableCell>
                          {u.email !== SESSION_MOCK.email && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => toggleActivoUsuario(u.id, u.activo)}
                              className="text-xs gap-1"
                            >
                              {u.activo ? (
                                <XCircle size={14} className="text-red-500" />
                              ) : (
                                <CheckCircle2 size={14} className="text-green-500" />
                              )}
                              {u.activo ? "Desactivar" : "Activar"}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB: AUDITORÍA */}
        {tab === "auditoria" && (
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center gap-2 border-b pb-4">
              <History size={20} className="text-green-600" />
              <CardTitle className="text-base">Registro de Auditoría</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Factura</TableHead>
                    <TableHead>Acción</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>IP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditoria.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-gray-400">
                        No hay auditoría
                      </TableCell>
                    </TableRow>
                  ) : (
                    [...auditoria]
                      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
                      .map((reg) => (
                        <TableRow key={reg.id}>
                          <TableCell className="text-sm text-gray-500">
                            {new Date(reg.fecha).toLocaleString("es-CL")}
                          </TableCell>
                          <TableCell className="text-sm font-medium">{reg.admin_id}</TableCell>
                          <TableCell className="font-mono text-sm">{reg.nro_factura}</TableCell>
                          <TableCell>
                            <span
                              className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 w-fit ${
                                reg.accion === "APROBAR"
                                  ? "bg-green-100 text-green-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {reg.accion === "APROBAR" ? (
                                <CheckCircle2 size={14} className="text-green-700" />
                              ) : (
                                <XCircle size={14} className="text-red-700" />
                              )}
                              {reg.accion}
                            </span>
                          </TableCell>
                          <TableCell
                            className="text-sm text-gray-500 max-w-[200px] truncate"
                            title={reg.motivo || ""}
                          >
                            {reg.motivo || "—"}
                          </TableCell>
                          <TableCell className="text-xs text-gray-400 font-mono">
                            {reg.ip_address}
                          </TableCell>
                        </TableRow>
                      ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>

      {/* MODAL: MOTIVO DE RECHAZO */}
      <Dialog open={modalRechazoOpen} onOpenChange={setModalRechazoOpen}>
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center gap-2 text-red-600">
              <AlertCircle size={22} className="text-red-600" />
              <DialogTitle>
                Rechazar {seleccionadas.size} factura{seleccionadas.size > 1 ? "s" : ""}
              </DialogTitle>
            </div>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label htmlFor="motivo-rechazo">
              Motivo del rechazo <span className="text-red-500">*</span>
            </Label>
            <textarea
              id="motivo-rechazo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full border rounded-md p-3 text-sm resize-none focus:ring-2 focus:ring-red-400 outline-none"
              rows={4}
              placeholder="Describa el motivo..."
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => { setModalRechazoOpen(false); setMotivo(""); }}
              disabled={procesando}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="gap-2"
              onClick={() => procesar("RECHAZAR")}
              disabled={procesando || !motivo.trim()}
            >
              {procesando ? (
                <RefreshCw className="animate-spin text-white" size={16} />
              ) : (
                <XCircle size={16} className="text-white" />
              )}
              Confirmar rechazo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}