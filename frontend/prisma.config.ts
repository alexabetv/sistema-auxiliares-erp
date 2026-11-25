// prisma.config.ts - Configuracion del CLI de Prisma 7
// Prisma 7 ya no lee la URL desde schema.prisma ni el seed desde package.json:
// ambos se definen aqui. Tampoco carga .env solo, por eso se importa dotenv.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Se usa process.env (y no env()) para que `prisma generate` funcione
    // durante el build de Docker, cuando DATABASE_URL todavia no existe.
    url: process.env.DATABASE_URL ?? "",
  },
});
