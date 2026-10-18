-- CreateEnum
CREATE TYPE "EstadoFactura" AS ENUM ('APROBADO', 'RECHAZADO', 'PENDIENTE');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('admin', 'viewer');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'admin',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Factura" (
    "id" TEXT NOT NULL,
    "nroFactura" TEXT NOT NULL,
    "nombreProveedor" TEXT NOT NULL,
    "importeFactura" DOUBLE PRECISION NOT NULL,
    "fechaFactura" TIMESTAMP(3) NOT NULL,
    "estadoFlexfield" "EstadoFactura" NOT NULL DEFAULT 'PENDIENTE',
    "descripcionEstado" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Factura_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineaFactura" (
    "id" TEXT NOT NULL,
    "nroLinea" INTEGER NOT NULL,
    "descripcion" TEXT NOT NULL,
    "montoLinea" DOUBLE PRECISION NOT NULL,
    "facturaId" TEXT NOT NULL,

    CONSTRAINT "LineaFactura_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ErrorETL" (
    "id" TEXT NOT NULL,
    "nroFactura" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ErrorETL_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RespuestaERP" (
    "id" TEXT NOT NULL,
    "nroFactura" TEXT NOT NULL,
    "estadoErp" TEXT NOT NULL,
    "fechaRespuesta" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RespuestaERP_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ControlETL" (
    "id" TEXT NOT NULL,
    "fechaEjecucion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estado" TEXT NOT NULL,
    "registrosProcesados" INTEGER NOT NULL,
    "duracionMs" INTEGER NOT NULL,

    CONSTRAINT "ControlETL_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Factura_nroFactura_key" ON "Factura"("nroFactura");

-- CreateIndex
CREATE INDEX "ErrorETL_nroFactura_idx" ON "ErrorETL"("nroFactura");

-- CreateIndex
CREATE INDEX "RespuestaERP_nroFactura_idx" ON "RespuestaERP"("nroFactura");

-- AddForeignKey
ALTER TABLE "LineaFactura" ADD CONSTRAINT "LineaFactura_facturaId_fkey" FOREIGN KEY ("facturaId") REFERENCES "Factura"("id") ON DELETE CASCADE ON UPDATE CASCADE;
