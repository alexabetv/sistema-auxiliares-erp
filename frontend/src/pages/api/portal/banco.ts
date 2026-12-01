// PUT /api/portal/banco — el trabajador registra o cambia la cuenta donde
// Tesoreria le devuelve lo que gasto de su bolsillo.
// Control antifraude: la cuenta debe estar a nombre del propio trabajador.
// Titular y RUT del titular salen de su ficha, no del formulario, asi nadie
// puede desviar un reembolso a la cuenta de un tercero.
// La respuesta devuelve el numero enmascarado: el completo solo lo ve el admin.
import { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { metodo } from "@/lib/auth";
import { exigirRendidor } from "@/lib/portal";
import { BANCOS, enmascararCuenta, ETIQUETA_CUENTA, TipoCuentaBancaria } from "@/lib/fondosTipos";

const TIPOS = Object.keys(ETIQUETA_CUENTA) as TipoCuentaBancaria[];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["PUT"])) return;
  const ctx = await exigirRendidor(req, res);
  if (!ctx) return;

  const b = req.body ?? {};
  const banco = String(b.banco ?? "").trim();
  const tipoCuenta = String(b.tipoCuenta ?? "") as TipoCuentaBancaria;
  const numeroCuenta = String(b.numeroCuenta ?? "").replace(/[\s.-]/g, "");
  const correoAviso = String(b.correoAviso ?? "").trim().toLowerCase().slice(0, 120);

  if (!BANCOS.includes(banco)) return res.status(400).json({ error: "Elige un banco de la lista." });
  if (!TIPOS.includes(tipoCuenta)) return res.status(400).json({ error: "Elige el tipo de cuenta." });
  if (!/^\d{4,20}$/.test(numeroCuenta)) return res.status(400).json({ error: "El número de cuenta debe tener entre 4 y 20 dígitos." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoAviso)) return res.status(400).json({ error: "Ingresa un correo válido para el aviso de transferencia." });
  if (b.confirmaTitular !== true) return res.status(400).json({ error: "Confirma que la cuenta está a tu nombre." });

  const datos = {
    banco, tipoCuenta, numeroCuenta, correoAviso,
    titular: ctx.trabajador.nombre,
    rutTitular: ctx.rut,
  };
  const g = await prisma.datosBancarios.upsert({ where: { rut: ctx.rut }, update: datos, create: { rut: ctx.rut, ...datos } });
  return res.status(200).json({
    banco: g.banco, tipoCuenta: g.tipoCuenta, numeroCuenta: enmascararCuenta(g.numeroCuenta),
    titular: g.titular, correoAviso: g.correoAviso, actualizadoEn: g.actualizadoEn,
  });
}
