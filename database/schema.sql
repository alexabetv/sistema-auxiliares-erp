-- ============================================================================
-- schema.sql - Esquema de base de datos del Sistema Auxiliares ERP
-- Motor: PostgreSQL 16
--
-- Este archivo es DOCUMENTACION del diseño de base de datos (util para el
-- informe de tesis). La creacion real de las tablas la hace Prisma
-- automaticamente mediante migraciones (ver frontend/prisma/schema.prisma),
-- no hace falta correr este .sql a mano salvo que quieras revisarlo o
-- recrear la base en otra herramienta.
-- ============================================================================

CREATE TYPE "EstadoFactura" AS ENUM ('APROBADO', 'RECHAZADO', 'PENDIENTE');
CREATE TYPE "Role" AS ENUM ('admin', 'viewer');

-- Usuarios que pueden iniciar sesion en el panel
CREATE TABLE "User" (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,
    password   TEXT NOT NULL,          -- hash bcrypt, nunca texto plano
    role       "Role" NOT NULL DEFAULT 'admin',
    "createdAt" TIMESTAMP NOT NULL DEFAULT now()
);

-- Facturas procesadas por el ETL
CREATE TABLE "Factura" (
    id                  TEXT PRIMARY KEY,
    "nroFactura"        TEXT NOT NULL UNIQUE,
    "nombreProveedor"   TEXT NOT NULL,
    "importeFactura"    DOUBLE PRECISION NOT NULL,
    "fechaFactura"      TIMESTAMP NOT NULL,
    "estadoFlexfield"   "EstadoFactura" NOT NULL DEFAULT 'PENDIENTE',
    "descripcionEstado" TEXT NOT NULL,
    "createdAt"         TIMESTAMP NOT NULL DEFAULT now(),
    "updatedAt"         TIMESTAMP NOT NULL
);

-- Detalle de lineas de cada factura
CREATE TABLE "LineaFactura" (
    id          TEXT PRIMARY KEY,
    "nroLinea"  INTEGER NOT NULL,
    descripcion TEXT NOT NULL,
    "montoLinea" DOUBLE PRECISION NOT NULL,
    "facturaId" TEXT NOT NULL REFERENCES "Factura"(id) ON DELETE CASCADE
);

-- Errores detectados durante la validacion/ETL
CREATE TABLE "ErrorETL" (
    id          TEXT PRIMARY KEY,
    "nroFactura" TEXT NOT NULL,
    motivo      TEXT NOT NULL,
    fecha       TIMESTAMP NOT NULL DEFAULT now()
);

-- Respuestas recibidas desde el ERP destino
CREATE TABLE "RespuestaERP" (
    id              TEXT PRIMARY KEY,
    "nroFactura"    TEXT NOT NULL,
    "estadoErp"     TEXT NOT NULL,
    "fechaRespuesta" TIMESTAMP NOT NULL DEFAULT now()
);

-- Historial de corridas del proceso ETL
CREATE TABLE "ControlETL" (
    id                    TEXT PRIMARY KEY,
    "fechaEjecucion"      TIMESTAMP NOT NULL DEFAULT now(),
    estado                TEXT NOT NULL,
    "registrosProcesados" INTEGER NOT NULL,
    "duracionMs"          INTEGER NOT NULL
);

CREATE INDEX idx_errores_nrofactura    ON "ErrorETL" ("nroFactura");
CREATE INDEX idx_respuestas_nrofactura ON "RespuestaERP" ("nroFactura");
