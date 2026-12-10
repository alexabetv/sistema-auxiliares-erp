-- Las rendiciones del portal ahora se publican en el panel en cuanto se
-- envian (POST /api/portal/rendiciones). Las que se enviaron antes de ese
-- cambio y siguen ENVIADA no tienen documento: se crea aqui, igual que lo
-- haria la API (PENDIENTE, misma descripcion, IVA en una linea aparte).
-- La descripcion debe coincidir con DESCRIPCION_RECIBIDA de src/lib/rendicion.ts.

INSERT INTO "Factura" ("id", "nroFactura", "nombreProveedor", "importeFactura", "fechaFactura",
                       "estadoFlexfield", "descripcionEstado", "rutRendidor", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text,
       'REND-' || (3000 + r."numero"),
       r."nombre",
       r."total",
       date_trunc('day', r."fechaDocumento"),
       'PENDIENTE'::"EstadoFactura",
       'Recibida desde el portal: pendiente de revisión',
       r."rut",
       r."creadaEn",
       CURRENT_TIMESTAMP
FROM "RendicionPortal" r
WHERE r."estado" = 'ENVIADA'
  AND NOT EXISTS (SELECT 1 FROM "Factura" f WHERE f."nroFactura" = 'REND-' || (3000 + r."numero"));

INSERT INTO "LineaFactura" ("id", "nroLinea", "descripcion", "montoLinea", "facturaId")
SELECT gen_random_uuid()::text,
       row_number() OVER (PARTITION BY p."facturaId" ORDER BY p."nro", p."parte"),
       p."texto", p."monto", p."facturaId"
FROM (
    SELECT f."id" AS "facturaId", l."nroLinea" AS "nro", 1 AS "parte",
           CASE WHEN l."nroComprobante" <> '' THEN l."descripcion" || ' (doc. ' || l."nroComprobante" || ')'
                ELSE l."descripcion" END AS "texto",
           CASE WHEN l."conIva" AND l."iva" > 0 THEN l."neto" ELSE l."total" END AS "monto"
    FROM "RendicionPortal" r
    JOIN "LineaRendicionPortal" l ON l."rendicionId" = r."id"
    JOIN "Factura" f ON f."nroFactura" = 'REND-' || (3000 + r."numero")
    WHERE f."descripcionEstado" = 'Recibida desde el portal: pendiente de revisión'
      AND NOT EXISTS (SELECT 1 FROM "LineaFactura" x WHERE x."facturaId" = f."id")
    UNION ALL
    SELECT f."id", l."nroLinea", 2, '[IVA] ' || l."descripcion", l."iva"
    FROM "RendicionPortal" r
    JOIN "LineaRendicionPortal" l ON l."rendicionId" = r."id"
    JOIN "Factura" f ON f."nroFactura" = 'REND-' || (3000 + r."numero")
    WHERE f."descripcionEstado" = 'Recibida desde el portal: pendiente de revisión'
      AND l."conIva" AND l."iva" > 0
      AND NOT EXISTS (SELECT 1 FROM "LineaFactura" x WHERE x."facturaId" = f."id")
) p;
