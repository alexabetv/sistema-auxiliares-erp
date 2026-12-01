// GET /api/portal/catalogo — que tipos de gasto puede rendir el trabajador en
// su area y si su area recupera IVA. Solo responde si/no por tipo: las
// cuentas contables y los centros de costo no salen del servidor
// (segregacion de funciones: eso es informacion de Contabilidad).
import { NextApiRequest, NextApiResponse } from "next";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";
import { habilitacionPara } from "@/lib/cuentasGasto";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ habilitacion: await habilitacionPara(ctx.trabajador.centroCosto) });
}
