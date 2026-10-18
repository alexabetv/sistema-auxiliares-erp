// prisma/seed.ts
// Crea datos 100% FICTICIOS para poder demostrar el sistema funcionando
// sin usar ninguna informacion real de TVN ni de proveedores reales.
//
// Se ejecuta con: pnpm prisma db seed
// (o automaticamente al levantar docker-compose la primera vez)

import { PrismaClient } from "../src/generated/prisma";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const PROVEEDORES_FICTICIOS = [
  "Comercial Andina Ltda.",
  "Distribuidora Sur SpA",
  "Soluciones Pacifico SA",
  "Importadora Cordillera Ltda.",
  "Servicios Maipo SpA",
  "Grupo Araucaria SA",
  "Logistica Bio-Bio Ltda.",
  "Tecnologia Valparaiso SpA",
];

const ESTADOS = ["APROBADO", "RECHAZADO", "PENDIENTE"] as const;
const MOTIVOS_RECHAZO = [
  "Monto no concuerda con orden de compra",
  "Proveedor inhabilitado temporalmente",
  "Factura duplicada en el sistema",
  "Documento tributario no coincide",
];
const DESCRIPCIONES_OK = ["Procesado OK", "Validacion exitosa"];
const DESCRIPCIONES_PENDIENTE = [
  "En revision contable",
  "Esperando validacion",
  "Pendiente de firma",
];

function aleatorio<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function main() {
  console.log("Sembrando datos ficticios...");

  // --- Usuario de prueba para iniciar sesion ---
  const email = process.env.SEED_ADMIN_EMAIL ?? "admin@demo.local";
  const password = process.env.SEED_ADMIN_PASSWORD ?? "Demo1234!";
  const name = process.env.SEED_ADMIN_NAME ?? "Administrador Demo";
  const hash = await bcrypt.hash(password, 10);

  await prisma.user.upsert({
    where: { email },
    update: { password: hash, name },
    create: { email, password: hash, name, role: "admin" },
  });
  console.log(`Usuario demo listo -> ${email} / ${password}`);

  // --- Facturas ficticias ---
  await prisma.lineaFactura.deleteMany({});
  await prisma.factura.deleteMany({});
  await prisma.errorETL.deleteMany({});
  await prisma.respuestaERP.deleteMany({});
  await prisma.controlETL.deleteMany({});

  for (let i = 1; i <= 25; i++) {
    const nro = `F-${String(i).padStart(4, "0")}`;
    const estado = aleatorio(ESTADOS);
    const descripcion =
      estado === "APROBADO"
        ? aleatorio(DESCRIPCIONES_OK)
        : estado === "PENDIENTE"
        ? aleatorio(DESCRIPCIONES_PENDIENTE)
        : aleatorio(MOTIVOS_RECHAZO);

    const importe = Math.round((Math.random() * 3_000_000 + 50_000) / 1000) * 1000;
    const fecha = new Date(2024, 2, i); // marzo 2024, dia i

    const factura = await prisma.factura.create({
      data: {
        nroFactura: nro,
        nombreProveedor: aleatorio(PROVEEDORES_FICTICIOS),
        importeFactura: importe,
        fechaFactura: fecha,
        estadoFlexfield: estado,
        descripcionEstado: descripcion,
        lineas: {
          create: [
            { nroLinea: 1, descripcion: "Servicio principal - " + nro, montoLinea: Math.round(importe * 0.7) },
            { nroLinea: 2, descripcion: "Materiales asociados", montoLinea: Math.round(importe * 0.15) },
            { nroLinea: 3, descripcion: "IVA (19%)", montoLinea: Math.round(importe * 0.15) },
          ],
        },
      },
    });

    if (estado === "RECHAZADO") {
      await prisma.errorETL.create({
        data: { nroFactura: factura.nroFactura, motivo: descripcion, fecha },
      });
    }
    if (estado === "APROBADO" && Math.random() > 0.3) {
      await prisma.respuestaERP.create({
        data: {
          nroFactura: factura.nroFactura,
          estadoErp: aleatorio(["CONTABILIZADO", "EN_PROCESO", "REVISION_ERP"]),
          fechaRespuesta: fecha,
        },
      });
    }
  }

  // --- Historial de corridas ETL ficticias ---
  const estadosEtl = ["EXITOSO", "EXITOSO", "CON_ERRORES", "EXITOSO", "FALLIDO"];
  for (let i = 0; i < estadosEtl.length; i++) {
    await prisma.controlETL.create({
      data: {
        fechaEjecucion: new Date(2024, 2, 20 - i, 8, 0),
        estado: estadosEtl[i],
        registrosProcesados: estadosEtl[i] === "FALLIDO" ? 0 : Math.floor(Math.random() * 10) + 15,
        duracionMs: Math.floor(Math.random() * 2000) + 300,
      },
    });
  }

  console.log("Datos ficticios creados correctamente.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
