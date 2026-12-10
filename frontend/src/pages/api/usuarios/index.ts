// /api/usuarios (solo admin)
//   GET  -> cuentas del panel y del portal, con sus datos de trabajador
//   POST -> crea la cuenta de un rendidor a partir de correo + RUT.
//           Los demas datos salen del maestro de trabajadores. Devuelve una
//           contraseña temporal UNA sola vez; el rendidor debe cambiarla.
import { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { exigirRol, metodo } from "@/lib/auth";
import { claveTemporal } from "@/lib/clave";
import { normalizarRut, rutValido } from "@/lib/rut";

// "demo.local" era el dominio de versiones anteriores: se ignora si quedo definido en Railway
const dominioEnv = process.env.EMPRESA_DOMINIO?.trim().toLowerCase();
export const DOMINIO = dominioEnv && dominioEnv !== "demo.local" ? dominioEnv : "auxerp.cl";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!metodo(req, res, ["GET", "POST"])) return;
  if (!(await exigirRol(req, res, ["admin"]))) return;

  if (req.method === "GET") {
    const usuarios = await prisma.user.findMany({
      orderBy: [{ role: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, email: true, role: true, rut: true, activo: true,
        debeCambiarClave: true, ultimoAcceso: true, createdAt: true,
        trabajador: { select: { cargo: true, area: true, centroCosto: true } },
        _count: { select: { rendiciones: true } },
      },
    });
    const sinCuenta = await prisma.trabajador.count({ where: { usuario: null } });
    return res.status(200).json({ usuarios, dominio: DOMINIO, trabajadoresSinCuenta: sinCuenta });
  }

  // POST: crear rendidor
  const { correo, rut } = (req.body ?? {}) as { correo?: string; rut?: string };
  const email = String(correo ?? "").toLowerCase().trim();
  const rutNorm = normalizarRut(String(rut ?? ""));

  if (!email.endsWith(`@${DOMINIO}`)) {
    return res.status(400).json({ error: `El correo debe ser del dominio de la empresa (@${DOMINIO}).`, campo: "correo" });
  }
  if (!rutValido(rutNorm)) {
    return res.status(400).json({ error: "RUT inválido: el dígito verificador no corresponde.", campo: "rut" });
  }
  const trabajador = await prisma.trabajador.findUnique({ where: { rut: rutNorm }, include: { usuario: true } });
  if (!trabajador) {
    return res.status(404).json({ error: "No hay un trabajador con ese RUT en el maestro de trabajadores.", campo: "rut" });
  }
  if (trabajador.correo.toLowerCase() !== email) {
    return res.status(400).json({ error: "El correo no corresponde al RUT ingresado según el maestro de trabajadores.", campo: "correo" });
  }
  if (trabajador.usuario) {
    return res.status(409).json({ error: "Este trabajador ya tiene una cuenta.", campo: "rut" });
  }
  if (await prisma.user.findUnique({ where: { email } })) {
    return res.status(409).json({ error: "Ya existe una cuenta con ese correo.", campo: "correo" });
  }

  const temporal = claveTemporal();
  const usuario = await prisma.user.create({
    data: {
      email,
      name: trabajador.nombre,
      rut: rutNorm,
      role: "rendidor",
      password: await bcrypt.hash(temporal, 10),
      debeCambiarClave: true,
    },
    select: { id: true, name: true, email: true },
  });
  return res.status(201).json({ usuario, claveTemporal: temporal });
}
