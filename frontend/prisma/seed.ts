// prisma/seed.ts
// Crea (o actualiza) el usuario de prueba para iniciar sesion en el panel.
//
// IMPORTANTE: el seed ya NO genera facturas con estados al azar ni borra
// datos. Las facturas, errores, respuestas del ERP y el historial de
// corridas los publica el ETL (etl/src/etl_aux_erp.py) con el resultado REAL
// de la validacion. Antes este archivo borraba todo en cada despliegue y
// cargaba estados aleatorios.
//
// Se ejecuta con: pnpm prisma db seed (o al arrancar el contenedor)

import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@demo.local").toLowerCase().trim();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "Demo1234!";
  const name = process.env.SEED_ADMIN_NAME ?? "Administrador Demo";
  const hash = await bcrypt.hash(password, 10);

  await prisma.user.upsert({
    where: { email },
    update: { password: hash, name },
    create: { email, password: hash, name, role: "admin" },
  });
  console.log(`Usuario demo listo -> ${email}`);

  const facturas = await prisma.factura.count();
  if (facturas === 0) {
    console.log(
      "El panel aun no tiene facturas. Ejecuta el ETL para validar los archivos y publicar " +
        "los resultados:  cd etl && python src/etl_aux_erp.py",
    );
  } else {
    console.log(`El panel tiene ${facturas} facturas publicadas por el ETL.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
