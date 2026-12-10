// prisma/seed.ts
// 1. Crea (o actualiza) el usuario administrador del panel.
// 2. Carga el maestro de trabajadores ficticios (Empresa Ficticia S.A.). Sus RUT
//    son los mismos de etl/data/demo/*.csv, para que la cuenta de cada
//    rendidor vea las rendiciones que el ETL publica con su RUT.
// 3. Presupuesto de cada area y fondo inicial de cada trabajador. Solo se
//    crean si no existen: no pisan lo que el administrador cambie despues.
// 4. Crea la cuenta del trabajador de prueba (trabajador@auxerp.cl).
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

// Valores de versiones anteriores (dominio "demo"): si Railway todavia tiene esas
// variables definidas, se ignoran para no volver a crear las cuentas antiguas.
const LEGADO = /(^|@)demo\.(cl|local)$/i;
const env = (nombre: string) => {
  const v = process.env[nombre]?.trim();
  return v && !LEGADO.test(v) ? v : undefined;
};
const DOMINIO = (env("EMPRESA_DOMINIO") ?? "auxerp.cl").toLowerCase();

// Areas ficticias por centro de costo
const AREAS: Record<string, string> = {
  "4301": "Operaciones",
  "4601": "Comercial",
  "5201": "Producción",
  "9401": "Administración",
  "9501": "Gerencia de Proyectos",
};

// Presupuesto del periodo por area (ficticio)
const PRESUPUESTOS: Record<string, number> = {
  Operaciones: 3_500_000,
  Comercial: 1_500_000,
  "Producción": 2_500_000,
  "Administración": 3_000_000,
  "Gerencia de Proyectos": 2_500_000,
};

// Reserva de emergencia por area (aparte del presupuesto, ficticia)
const RESERVAS_EMERGENCIA: Record<string, number> = {
  Operaciones: 800_000,
  Comercial: 300_000,
  "Producción": 600_000,
  "Administración": 400_000,
  "Gerencia de Proyectos": 500_000,
};

// Fondo de emergencia de ejemplo: [RUT, monto, glosa, fecha]
const EMERGENCIAS: [string, number, string, string][] = [
  ["9998500-3", 150_000, "Emergencia: reparación de vehículo en terreno", "2026-10-14"],
];

// Fondos entregados a cada trabajador: [RUT, monto, glosa, fecha]
const ASIGNACIONES: [string, number, string, string][] = [
  ["9998500-3", 900_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["13360060-4", 700_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["16430815-4", 500_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["16586960-5", 500_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["18858183-8", 1_200_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["18858183-8", 300_000, "Refuerzo por cierre de mes", "2026-10-20"],
  ["9721960-5", 900_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["11746093-2", 400_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["18426773-K", 500_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["17337510-7", 600_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["15056747-5", 800_000, "Fondo por rendir de octubre", "2026-10-01"],
  ["21142824-4", 600_000, "Fondo por rendir de octubre", "2026-10-01"],
];

// [RUT, nombre, cargo, centro de costo]. Todos ficticios.
const TRABAJADORES: [string, string, string, string][] = [
  ["9998500-3", "Camila Rojas Fuentes", "Coordinadora de terreno", "4301"],
  ["13360060-4", "Matias Soto Herrera", "Productor", "5201"],
  ["16430815-4", "Valentina Diaz Morales", "Ejecutiva comercial", "4601"],
  ["16586960-5", "Benjamin Castro Pino", "Técnico de operaciones", "4301"],
  ["18858183-8", "Alexabet Villasmil", "Profesional de proyectos", "9501"],
  ["9721960-5", "Joaquin Vera Salinas", "Jefe de producción", "5201"],
  ["11746093-2", "Antonia Munoz Bravo", "Asistente de producción", "5201"],
  ["18426773-K", "Isidora Pena Valdes", "Ejecutiva comercial", "4601"],
  ["17337510-7", "Diego Navarro Toledo", "Técnico de operaciones", "4301"],
  ["15056747-5", "Javiera Sepulveda Rios", "Coordinadora administrativa", "9401"],
  ["21142824-4", "Lucas Fuentealba Ortiz", "Asistente de terreno", "4301"],
];

// "Camila Rojas Fuentes" -> "camila.rojas@auxerp.cl"
function correoDe(nombre: string) {
  const [n, a] = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(" ");
  return `${n}.${a}@${DOMINIO}`;
}

async function main() {
  // 1. Administrador
  const email = (env("SEED_ADMIN_EMAIL") ?? "admin@auxerp.cl").toLowerCase().trim();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "admin123";
  const name = process.env.SEED_ADMIN_NAME ?? "Alexabet Villasmil";
  const hash = await bcrypt.hash(password, 10);
  // Bases creadas con un correo anterior del administrador: se renombra esa
  // cuenta en vez de dejar dos administradores
  const ANTERIORES = ["admin@demo.cl", "admin@demo.local", "admin.alexabet@demo.local"].filter((c) => c !== email);
  if (!(await prisma.user.findUnique({ where: { email } }))) {
    const previa = await prisma.user.findFirst({ where: { email: { in: ANTERIORES }, role: "admin" } });
    if (previa) await prisma.user.update({ where: { id: previa.id }, data: { email } });
  }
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

  // 3. Presupuestos por area y fondos iniciales (solo si no existen)
  for (const [centroCosto, nombre] of Object.entries(AREAS)) {
    await prisma.area.upsert({
      where: { nombre },
      update: {},
      create: { nombre, centroCosto, presupuesto: PRESUPUESTOS[nombre] ?? 0, fondoEmergencia: RESERVAS_EMERGENCIA[nombre] ?? 0 },
    });
  }
  if ((await prisma.movimientoFondo.count({ where: { tipo: "EMERGENCIA" } })) === 0) {
    await prisma.movimientoFondo.createMany({
      data: EMERGENCIAS.map(([rut, monto, glosa, fecha]) => ({
        rut, monto, glosa, tipo: "EMERGENCIA" as const, creadoPor: "Carga inicial",
        creadoEn: new Date(`${fecha}T12:00:00Z`),
      })),
    });
  }
  if ((await prisma.movimientoFondo.count()) === 0) {
    await prisma.movimientoFondo.createMany({
      data: ASIGNACIONES.map(([rut, monto, glosa, fecha]) => ({
        rut, monto, glosa, tipo: "ASIGNACION" as const, creadoPor: "Carga inicial",
        creadoEn: new Date(`${fecha}T12:00:00Z`),
      })),
    });
    console.log(`Fondos: ${ASIGNACIONES.length} asignaciones iniciales cargadas.`);
  }

  // 4. Cuenta de trabajador de prueba. Por defecto Alexabet Villasmil (Gerencia
  //    de Proyectos): tiene documentos aprobados, con observaciones y rechazados
  const claveRendidor = process.env.SEED_RENDIDOR_PASSWORD ?? "trabajador123";
  const correoRendidor = (env("SEED_RENDIDOR_EMAIL") ?? "trabajador@auxerp.cl").toLowerCase().trim();
  const rut = process.env.SEED_RENDIDOR_RUT ?? "18858183-8";
  const t = await prisma.trabajador.findUnique({ where: { rut } });
  if (t) {
    const h = await bcrypt.hash(claveRendidor, 10);
    // Por RUT: si la cuenta ya existia con otro nombre o correo, se actualiza
    await prisma.user.upsert({
      where: { rut },
      update: { email: correoRendidor, password: h, name: t.nombre, role: "rendidor", activo: true },
      create: { email: correoRendidor, password: h, name: t.nombre, rut, role: "rendidor" },
    });
    console.log(`Trabajador de prueba listo -> ${correoRendidor}`);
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
