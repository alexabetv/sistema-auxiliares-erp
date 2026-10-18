// src/lib/prisma.ts
// Cliente unico de Prisma. En desarrollo, Next.js recarga los modulos
// muy seguido; sin este patron se abririan demasiadas conexiones a la BD.
import { PrismaClient } from "@/generated/prisma";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
