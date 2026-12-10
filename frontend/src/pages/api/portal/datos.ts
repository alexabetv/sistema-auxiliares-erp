// GET /api/portal/datos — todo lo del rendidor con sesion, en una respuesta:
// sus datos de trabajador, sus documentos con su estado, las rendiciones que
// envio desde el portal, su fondo (regular, emergencia y reembolsos), los
// totales de SU area y sus datos bancarios (enmascarados).
// Todo filtrado por el RUT de SU cuenta (nunca por un parametro de la peticion).
//
// Segregacion de funciones (ISO 27001, A.5.3 / A.8.3): el trabajador no
// recibe informacion de Contabilidad. Aqui NO salen cuentas ni centros de
// costo, el texto tecnico del validador, respuestas del ERP, montos de otras
// areas ni datos de otros trabajadores. Si recibe el estado de cada rendicion
// suya, el motivo del rechazo explicado en sus terminos y los totales de su area.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { DESCRIPCION_RECIBIDA } from "@/lib/rendicion";
import { exigirRendidor } from "@/lib/portal";
import { asignadoDelArea, emergenciaDelArea, saldoDe } from "@/lib/fondos";
import { enmascararCuenta } from "@/lib/fondosTipos";
import { explicarHallazgo } from "@/lib/explicacion";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;
  const t = ctx.trabajador;

  // Sin los documentos provisionales (recien enviados, nadie los reviso): el
  // trabajador los sigue viendo como su rendicion "En revision".
  const documentos = await prisma.factura.findMany({
    where: { rutRendidor: ctx.rut, descripcionEstado: { not: DESCRIPCION_RECIBIDA } },
    orderBy: { fechaFactura: "desc" },
    include: { lineas: { orderBy: { nroLinea: "asc" } } },
  });
  const [errores, solicitudes, saldo, movimientos, area, asignadoArea, emergenciaArea, companeros, banco] = await Promise.all([
    prisma.errorETL.findMany({ where: { nroFactura: { in: documentos.map((d) => d.nroFactura) } }, orderBy: { fecha: "desc" } }),
    prisma.rendicionPortal.findMany({
      where: { usuarioId: ctx.usuario.id },
      orderBy: { creadaEn: "desc" },
      include: { lineas: { orderBy: { nroLinea: "asc" } } },
    }),
    saldoDe(ctx.rut),
    prisma.movimientoFondo.findMany({ where: { rut: ctx.rut }, orderBy: { creadoEn: "asc" } }),
    prisma.area.findUnique({ where: { nombre: t.area } }),
    asignadoDelArea(t.area),
    emergenciaDelArea(t.area),
    prisma.trabajador.count({ where: { area: t.area } }),
    prisma.datosBancarios.findUnique({ where: { rut: ctx.rut } }),
  ]);

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    trabajador: { nombre: t.nombre, rut: t.rut, correo: t.correo, cargo: t.cargo, area: t.area },
    documentos: documentos.map((d) => ({
      nroFactura: d.nroFactura,
      importeFactura: d.importeFactura,
      fechaFactura: d.fechaFactura,
      estadoFlexfield: d.estadoFlexfield,
      lineas: d.lineas.map(({ nroLinea, descripcion, montoLinea }) => ({ nroLinea, descripcion, montoLinea })),
    })),
    // Por que se rechazo u observo: el error reescrito para el trabajador
    // (src/lib/explicacion.ts). Nunca el texto original del validador.
    motivos: errores.map((e) => ({ nroFactura: e.nroFactura, ...explicarHallazgo(e.motivo) })),
    solicitudes: solicitudes.map((s) => ({
      id: s.id, numero: s.numero, fechaDocumento: s.fechaDocumento, descripcion: s.descripcion, anticipo: s.anticipo,
      total: s.total, estado: s.estado, creadaEn: s.creadaEn, procesadaEn: s.procesadaEn,
      lineas: s.lineas.map((l) => ({
        nroLinea: l.nroLinea, fecha: l.fecha, tipoGasto: l.tipoGasto, descripcion: l.descripcion,
        nroComprobante: l.nroComprobante, conIva: l.conIva, neto: l.neto, iva: l.iva, total: l.total,
      })),
    })),
    fondo: {
      ...saldo,
      area: t.area,
      movimientos: movimientos.map(({ tipo, monto, glosa, creadoEn }) => ({ tipo, monto, glosa, fecha: creadoEn })),
    },
    // Montos del area: solo totales, nunca el detalle de otros trabajadores
    area: area && {
      nombre: area.nombre,
      trabajadores: companeros,
      presupuesto: area.presupuesto,
      asignado: asignadoArea,
      fondoEmergencia: area.fondoEmergencia,
      emergenciaEntregada: emergenciaArea,
    },
    banco: banco && {
      banco: banco.banco, tipoCuenta: banco.tipoCuenta, numeroCuenta: enmascararCuenta(banco.numeroCuenta),
      titular: banco.titular, correoAviso: banco.correoAviso, actualizadoEn: banco.actualizadoEn,
    },
  });
}
