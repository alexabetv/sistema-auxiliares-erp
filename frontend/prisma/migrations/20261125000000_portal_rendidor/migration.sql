-- Portal del rendidor: rol rendidor, maestro de trabajadores, catalogo contable
-- publicado por el ETL, rendiciones ingresadas en el portal y RUT en Factura.

-- CreateEnum
CREATE TYPE "EstadoRendicionPortal" AS ENUM ('ENVIADA', 'PROCESADA', 'ANULADA');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'rendidor';

-- AlterTable
ALTER TABLE "Factura" ADD COLUMN     "rutRendidor" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "activo" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "debeCambiarClave" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rut" TEXT,
ADD COLUMN     "ultimoAcceso" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Trabajador" (
    "rut" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "correo" TEXT NOT NULL,
    "cargo" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "centroCosto" TEXT NOT NULL,

    CONSTRAINT "Trabajador_pkey" PRIMARY KEY ("rut")
);

-- CreateTable
CREATE TABLE "CombinacionContable" (
    "compania" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,
    "centroCosto" TEXT NOT NULL,
    "vigente" BOOLEAN NOT NULL,

    CONSTRAINT "CombinacionContable_pkey" PRIMARY KEY ("compania","cuenta","centroCosto")
);

-- CreateTable
CREATE TABLE "RendicionPortal" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "rut" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "fechaDocumento" TIMESTAMP(3) NOT NULL,
    "descripcion" TEXT NOT NULL,
    "anticipo" TEXT,
    "total" DOUBLE PRECISION NOT NULL,
    "estado" "EstadoRendicionPortal" NOT NULL DEFAULT 'ENVIADA',
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "procesadaEn" TIMESTAMP(3),

    CONSTRAINT "RendicionPortal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineaRendicionPortal" (
    "id" TEXT NOT NULL,
    "rendicionId" TEXT NOT NULL,
    "nroLinea" INTEGER NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "tipoGasto" TEXT NOT NULL,
    "cuenta" TEXT NOT NULL,
    "centroCosto" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "nroComprobante" TEXT NOT NULL,
    "conIva" BOOLEAN NOT NULL,
    "neto" DOUBLE PRECISION NOT NULL,
    "iva" DOUBLE PRECISION NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "LineaRendicionPortal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Trabajador_correo_key" ON "Trabajador"("correo");

-- CreateIndex
CREATE UNIQUE INDEX "RendicionPortal_numero_key" ON "RendicionPortal"("numero");

-- CreateIndex
CREATE INDEX "RendicionPortal_rut_idx" ON "RendicionPortal"("rut");

-- CreateIndex
CREATE INDEX "Factura_rutRendidor_idx" ON "Factura"("rutRendidor");

-- CreateIndex
CREATE UNIQUE INDEX "User_rut_key" ON "User"("rut");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_rut_fkey" FOREIGN KEY ("rut") REFERENCES "Trabajador"("rut") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RendicionPortal" ADD CONSTRAINT "RendicionPortal_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaRendicionPortal" ADD CONSTRAINT "LineaRendicionPortal_rendicionId_fkey" FOREIGN KEY ("rendicionId") REFERENCES "RendicionPortal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

