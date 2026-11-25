// prisma/seed.ts
// 1. Crea (o actualiza) el usuario administrador del panel.
// 2. Carga el maestro de trabajadores ficticios (Empresa Demo S.A.). Sus RUT
//    son los mismos de etl/data/demo/*.csv, para que la cuenta de cada
//    rendidor vea las rendiciones que el ETL publica con su RUT.
// 3. Opcional: crea una cuenta de rendidor de demo si se define
//    SEED_RENDIDOR_PASSWORD (docker-compose lo hace en local).
//
// El seed NO genera facturas ni borra datos: eso lo publica el ETL.
// Se ejecuta con: pnpm prisma db seed (o al arrancar el contenedor)

import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const DOMINIO = (process.env.EMPRESA_DOMINIO ?? "demo.local").toLowerCase();

// Areas ficticias por centro de costo
const AREAS: Record<string, string> = {
  "4301": "Operaciones",
  "4601": "Comercial",
  "5201": "Producción",
  "9401": "Administración",
};

// [RUT, nombre, cargo, centro de costo]. Todos ficticios.
const TRABAJADORES: [string, string, string, string][] = [
  ["9998500-3", "Camila Rojas Fuentes", "Coordinadora de terreno", "4301"],
  ["13360060-4", "Matias Soto Herrera", "Productor", "5201"],
  ["16430815-4", "Valentina Diaz Morales", "Ejecutiva comercial", "4601"],
  ["16586960-5", "Benjamin Castro Pino", "Técnico de operaciones", "4301"],
  ["18858183-8", "Fernanda Lagos Riquelme", "Analista de administración", "9401"],
  ["9721960-5", "Joaquin Vera Salinas", "Jefe de producción", "5201"],
  ["11746093-2", "Antonia Munoz Bravo", "Asistente de producción", "5201"],
  ["18426773-K", "Isidora Pena Valdes", "Ejecutiva comercial", "4601"],
  ["17337510-7", "Diego Navarro Toledo", "Técnico de operaciones", "4301"],
  ["15056747-5", "Javiera Sepulveda Rios", "Coordinadora administrativa", "9401"],
  ["21142824-4", "Lucas Fuentealba Ortiz", "Asistente de terreno", "4301"],
];

// "Camila Rojas Fuentes" -> "camila.rojas@demo.local"
function correoDe(nombre: string) {
  const [n, a] = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(" ");
  return `${n}.${a}@${DOMINIO}`;
}

async function main() {
  // 1. Administrador
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@demo.local").toLowerCase().trim();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "Demo1234!";
  const name = process.env.SEED_ADMIN_NAME ?? "Administrador Demo";
  const hash = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { email },
    update: { password: hash, name },
    create: { email, password: hash, name, role: "admin" },
  });
  console.log(`Administrador listo -> ${email}`);

  // 2. Maestro de trabajadores
  for (const [rut, nombre, cargo, centroCosto] of TRABAJADORES) {
    const datos = { nombre, correo: correoDe(nombre), cargo, centroCosto, area: AREAS[centroCosto] };
    await prisma.trabajador.upsert({ where: { rut }, update: datos, create: { rut, ...datos } });
  }
  console.log(`Maestro de trabajadores: ${TRABAJADORES.length} trabajadores ficticios (dominio @${DOMINIO}).`);

  // 3. Rendidor de demo (opcional)
  const claveRendidor = process.env.SEED_RENDIDOR_PASSWORD;
  if (claveRendidor) {
    // Por defecto Fernanda Lagos: tiene documentos aprobados, con observaciones y rechazados
    const rut = process.env.SEED_RENDIDOR_RUT ?? "18858183-8";
    const t = await prisma.trabajador.findUnique({ where: { rut } });
    if (t) {
      const h = await bcrypt.hash(claveRendidor, 10);
      await prisma.user.upsert({
        where: { email: t.correo },
        update: { password: h, name: t.nombre, rut, role: "rendidor", activo: true },
        create: { email: t.correo, password: h, name: t.nombre, rut, role: "rendidor" },
      });
      console.log(`Rendidor de demo listo -> ${t.correo}`);
    }
  }

  const facturas = await prisma.factura.count();
  console.log(
    facturas === 0
      ? "El panel aun no tiene documentos. Ejecuta el ETL:  cd etl && python src/etl_aux_erp.py --una-vez"
      : `El panel tiene ${facturas} documentos publicados por el ETL.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
