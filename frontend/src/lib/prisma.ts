// src/lib/prisma.ts
// Cliente unico de Prisma 7. En Prisma 7 el cliente se conecta a traves de un
// "driver adapter" (@prisma/adapter-pg); sin el, `new PrismaClient()` falla.
// En desarrollo Next.js recarga los modulos seguido; el patron global evita
// abrir demasiadas conexiones.
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function crearCliente() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? crearCliente();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
