-- Fondo por rendir: presupuesto por area y movimientos de fondos por trabajador.
-- El saldo no se guarda; se calcula en src/lib/fondos.ts.
-- CreateEnum
CREATE TYPE "TipoMovimiento" AS ENUM ('ASIGNACION', 'DEVOLUCION', 'AJUSTE');

-- CreateTable
CREATE TABLE "Area" (
    "nombre" TEXT NOT NULL,
    "centroCosto" TEXT NOT NULL,
    "presupuesto" DOUBLE PRECISION NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Area_pkey" PRIMARY KEY ("nombre")
);

-- CreateTable
CREATE TABLE "MovimientoFondo" (
    "id" TEXT NOT NULL,
    "rut" TEXT NOT NULL,
    "tipo" "TipoMovimiento" NOT NULL,
    "monto" DOUBLE PRECISION NOT NULL,
    "glosa" TEXT NOT NULL,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MovimientoFondo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Area_centroCosto_key" ON "Area"("centroCosto");

-- CreateIndex
CREATE INDEX "MovimientoFondo_rut_idx" ON "MovimientoFondo"("rut");

-- AddForeignKey
ALTER TABLE "MovimientoFondo" ADD CONSTRAINT "MovimientoFondo_rut_fkey" FOREIGN KEY ("rut") REFERENCES "Trabajador"("rut") ON DELETE RESTRICT ON UPDATE CASCADE;

