// POST /api/portal/rendiciones — el rendidor envia una rendicion nueva.
// Se valida en el servidor con las mismas reglas del asistente
// (src/lib/rendicion.ts). RUT y nombre salen de la cuenta, no del formulario;
// el neto, el IVA y el total se recalculan aqui. Queda ENVIADA: el ETL la
// toma en su siguiente corrida y la valida con todas sus reglas.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";
import {
  COMPANIA, desglosarIva, nroPortal, RendicionEntrada, tipoPorId, validarRendicion,
} from "@/lib/rendicion";

const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["POST"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;

  const b = (req.body ?? {}) as Partial<RendicionEntrada> & { declaracion?: boolean };
  if (!b.declaracion) {
    return res.status(400).json({ error: "Debes aceptar la declaración antes de enviar." });
  }
  const entrada: RendicionEntrada = {
    fechaDocumento: texto(b.fechaDocumento, 10),
    descripcion: texto(b.descripcion, 200),
    anticipo: texto(b.anticipo, 12).toUpperCase() || undefined,
    lineas: (Array.isArray(b.lineas) ? b.lineas : []).slice(0, 50).map((l) => ({
      fecha: texto(l?.fecha, 10),
      tipoGasto: texto(l?.tipoGasto, 30),
      centroCosto: texto(l?.centroCosto, 10),
      descripcion: texto(l?.descripcion, 120),
      nroComprobante: texto(l?.nroComprobante, 30).toUpperCase(),
      conIva: Boolean(l?.conIva),
      total: Number(l?.total),
    })),
  };

  const catalogo = await prisma.combinacionContable.findMany({
    where: { compania: COMPANIA },
    select: { cuenta: true, centroCosto: true, vigente: true },
  });
  const errores = validarRendicion(entrada, catalogo).filter((p) => p.nivel === "error");
  if (errores.length > 0) {
    return res.status(400).json({ error: "La rendición tiene datos por corregir.", problemas: errores });
  }

  const lineas = entrada.lineas.map((l, i) => {
    const { neto, iva } = desglosarIva(l.total, l.conIva);
    return {
      nroLinea: i + 1,
      fecha: new Date(`${l.fecha}T12:00:00`),
      tipoGasto: tipoPorId(l.tipoGasto)!.nombre,
      cuenta: tipoPorId(l.tipoGasto)!.cuenta,
      centroCosto: l.centroCosto,
      descripcion: l.descripcion,
      nroComprobante: l.nroComprobante,
      conIva: l.conIva,
      neto,
      iva,
      total: l.total,
    };
  });

  const creada = await prisma.rendicionPortal.create({
    data: {
      usuarioId: ctx.usuario.id,
      rut: ctx.rut,
      nombre: ctx.trabajador.nombre,
      fechaDocumento: new Date(`${entrada.fechaDocumento}T12:00:00`),
      descripcion: entrada.descripcion,
      anticipo: entrada.anticipo ?? null,
      total: lineas.reduce((s, l) => s + l.total, 0),
      lineas: { create: lineas },
    },
    select: { id: true, numero: true, total: true },
  });
  return res.status(201).json({ ...creada, nro: nroPortal(creada.numero) });
}
