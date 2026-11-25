// GET /api/portal/datos — todo lo del rendidor con sesion, en una respuesta:
// sus datos de trabajador, sus documentos (con lineas), hallazgos del ETL,
// respuestas del ERP y las rendiciones que envio desde el portal.
// Todo filtrado por el RUT de SU cuenta (nunca por un parametro de la peticion).
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;

  const documentos = await prisma.factura.findMany({
    where: { rutRendidor: ctx.rut },
    orderBy: { fechaFactura: "desc" },
    include: { lineas: { orderBy: { nroLinea: "asc" } } },
  });
  const nros = documentos.map((d) => d.nroFactura);
  const [errores, respuestas, solicitudes] = await Promise.all([
    prisma.errorETL.findMany({ where: { nroFactura: { in: nros } }, orderBy: { fecha: "desc" } }),
    prisma.respuestaERP.findMany({ where: { nroFactura: { in: nros } }, orderBy: { fechaRespuesta: "desc" } }),
    prisma.rendicionPortal.findMany({
      where: { usuarioId: ctx.usuario.id },
      orderBy: { creadaEn: "desc" },
      include: { lineas: { orderBy: { nroLinea: "asc" } } },
    }),
  ]);

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    trabajador: {
      nombre: ctx.trabajador.nombre, rut: ctx.trabajador.rut, correo: ctx.trabajador.correo,
      cargo: ctx.trabajador.cargo, area: ctx.trabajador.area, centroCosto: ctx.trabajador.centroCosto,
    },
    documentos: documentos.map(({ id: _id, rutRendidor: _r, ...d }) => ({
      ...d,
      lineas: d.lineas.map(({ nroLinea, descripcion, montoLinea }) => ({ nroLinea, descripcion, montoLinea })),
    })),
    errores: errores.map(({ nroFactura, motivo, fecha }) => ({ nroFactura, motivo, fecha })),
    respuestas: respuestas.map(({ nroFactura, estadoErp, fechaRespuesta }) => ({ nroFactura, estadoErp, fechaRespuesta })),
    solicitudes,
  });
}
