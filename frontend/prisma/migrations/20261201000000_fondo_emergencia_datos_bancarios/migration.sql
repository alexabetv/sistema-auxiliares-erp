-- Fondo de emergencia por area, reembolsos al trabajador y sus datos bancarios.

-- AlterEnum
ALTER TYPE "TipoMovimiento" ADD VALUE 'EMERGENCIA';
ALTER TYPE "TipoMovimiento" ADD VALUE 'REEMBOLSO';

-- CreateEnum
CREATE TYPE "TipoCuentaBancaria" AS ENUM ('CORRIENTE', 'VISTA', 'AHORRO', 'CUENTA_RUT');

-- AlterTable
ALTER TABLE "Area" ADD COLUMN "fondoEmergencia" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Reserva inicial de las areas que ya existian (mismos valores que prisma/seed.ts)
UPDATE "Area" SET "fondoEmergencia" = 800000 WHERE "nombre" = 'Operaciones';
UPDATE "Area" SET "fondoEmergencia" = 300000 WHERE "nombre" = 'Comercial';
UPDATE "Area" SET "fondoEmergencia" = 600000 WHERE "nombre" = 'Producción';
UPDATE "Area" SET "fondoEmergencia" = 400000 WHERE "nombre" = 'Administración';

-- CreateTable
CREATE TABLE "DatosBancarios" (
    "rut" TEXT NOT NULL,
    "banco" TEXT NOT NULL,
    "tipoCuenta" "TipoCuentaBancaria" NOT NULL,
    "numeroCuenta" TEXT NOT NULL,
    "titular" TEXT NOT NULL,
    "rutTitular" TEXT NOT NULL,
    "correoAviso" TEXT NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DatosBancarios_pkey" PRIMARY KEY ("rut")
);

-- AddForeignKey
ALTER TABLE "DatosBancarios" ADD CONSTRAINT "DatosBancarios_rut_fkey" FOREIGN KEY ("rut") REFERENCES "Trabajador"("rut") ON DELETE RESTRICT ON UPDATE CASCADE;
