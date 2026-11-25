# coding: utf-8
# =============================================================================
# panel_db.py - Publica el resultado REAL del ETL en la base del panel web
#
# Antes, el panel mostraba estados generados al azar (seed.ts y
# generar_datos_demo.py). Ahora el ETL escribe aqui el resultado de la
# validacion, por lo que cada estado del panel tiene un motivo trazable.
#
# Tablas (creadas por las migraciones de Prisma del frontend):
#   "Factura", "LineaFactura", "ErrorETL", "RespuestaERP", "ControlETL"
#
# Motor:
#   - PostgreSQL si existe DATABASE_URL (Railway o docker-compose)
#   - SQLite local (data/salida/panel_demo.db) si no existe, para poder
#     probar el ETL completo sin ninguna base de datos instalada.
# =============================================================================
import logging
import os
import sqlite3
import uuid
from datetime import datetime
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

import validador_flexfield as v

logger = logging.getLogger(__name__)

ESTADO_PANEL = {v.VALIDO: 'APROBADO', v.ADVERTENCIA: 'PENDIENTE', v.ERROR: 'RECHAZADO'}

# Esquema equivalente a frontend/prisma/migrations (solo para el modo SQLite)
_DDL_SQLITE = [
    '''CREATE TABLE IF NOT EXISTS "Factura" (
        "id" TEXT PRIMARY KEY, "nroFactura" TEXT NOT NULL UNIQUE,
        "nombreProveedor" TEXT NOT NULL, "importeFactura" REAL NOT NULL,
        "fechaFactura" TIMESTAMP NOT NULL, "estadoFlexfield" TEXT NOT NULL DEFAULT 'PENDIENTE',
        "descripcionEstado" TEXT NOT NULL, "createdAt" TIMESTAMP NOT NULL,
        "updatedAt" TIMESTAMP NOT NULL)''',
    '''CREATE TABLE IF NOT EXISTS "LineaFactura" (
        "id" TEXT PRIMARY KEY, "nroLinea" INTEGER NOT NULL, "descripcion" TEXT NOT NULL,
        "montoLinea" REAL NOT NULL,
        "facturaId" TEXT NOT NULL REFERENCES "Factura"("id") ON DELETE CASCADE)''',
    '''CREATE TABLE IF NOT EXISTS "ErrorETL" (
        "id" TEXT PRIMARY KEY, "nroFactura" TEXT NOT NULL, "motivo" TEXT NOT NULL,
        "fecha" TIMESTAMP NOT NULL)''',
    '''CREATE TABLE IF NOT EXISTS "RespuestaERP" (
        "id" TEXT PRIMARY KEY, "nroFactura" TEXT NOT NULL, "estadoErp" TEXT NOT NULL,
        "fechaRespuesta" TIMESTAMP NOT NULL)''',
    '''CREATE TABLE IF NOT EXISTS "ControlETL" (
        "id" TEXT PRIMARY KEY, "fechaEjecucion" TIMESTAMP NOT NULL, "estado" TEXT NOT NULL,
        "registrosProcesados" INTEGER NOT NULL, "duracionMs" INTEGER NOT NULL)''',
]


class ConexionPanel:
    """Envoltura minima para usar el mismo SQL (%s) en PostgreSQL y SQLite."""

    def __init__(self, database_url, ruta_sqlite):
        if database_url:
            try:
                import psycopg2
            except ImportError:
                raise SystemExit('Falta psycopg2. Instala con: pip install -r requirements.txt')
            self.motor = 'postgres'
            self.conn = psycopg2.connect(_url_compatible_psycopg2(database_url))
            destino = urlsplit(database_url).hostname
        else:
            self.motor = 'sqlite'
            os.makedirs(os.path.dirname(ruta_sqlite), exist_ok=True)
            self.conn = sqlite3.connect(ruta_sqlite)
            self.conn.execute('PRAGMA foreign_keys = ON')
            for ddl in _DDL_SQLITE:
                self.conn.execute(ddl)
            destino = ruta_sqlite
        logger.info(f'Panel: conectado a {self.motor} ({destino})')

    def execute(self, sql, params=()):
        if self.motor == 'sqlite':
            sql = sql.replace('%s', '?')
            params = tuple(p.isoformat(sep=' ') if isinstance(p, datetime) else p for p in params)
        cur = self.conn.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self):
        self.conn.commit()

    def rollback(self):
        self.conn.rollback()

    def close(self):
        self.conn.close()


def _url_compatible_psycopg2(url):
    """
    Prisma usa URLs con '?schema=public', parametro que libpq/psycopg2 rechaza
    ("invalid URI query parameter"). Se elimina antes de conectar.
    """
    partes = urlsplit(url)
    query = [(k, val) for k, val in parse_qsl(partes.query) if k.lower() != 'schema']
    esquema = 'postgresql' if partes.scheme in ('postgres', 'postgresql') else partes.scheme
    return urlunsplit((esquema, partes.netloc, partes.path, urlencode(query), partes.fragment))


def conectar(database_url, ruta_sqlite):
    return ConexionPanel(database_url, ruta_sqlite)


def _id():
    return uuid.uuid4().hex


def limpiar_panel(conn):
    for tabla in ('"LineaFactura"', '"Factura"', '"ErrorETL"', '"RespuestaERP"'):
        conn.execute(f'DELETE FROM {tabla}')
    conn.commit()
    logger.info('Panel: datos anteriores eliminados (facturas, lineas, errores, respuestas).')


def publicar_validacion(conn, df_cab_val, df_lin_val, enviado=True):
    """
    Inserta/actualiza cada documento validado en "Factura" con su estado real,
    reemplaza sus lineas y registra cada hallazgo en "ErrorETL".
    Retorna la cantidad de documentos publicados.
    """
    ahora = datetime.now()
    lineas_por_doc = {}
    for _, l in df_lin_val.iterrows():
        lineas_por_doc.setdefault(str(l.get('nro_factura', '')).strip(), []).append(l)

    hallazgos = v.detalle_mensajes(df_cab_val, df_lin_val)
    nros_documentos = set()

    for _, c in df_cab_val.iterrows():
        nro = str(c.get('nro_factura', '')).strip()
        if not nro:
            continue
        nros_documentos.add(nro)
        estado = ESTADO_PANEL.get(c.get('estado_flexfield'), 'PENDIENTE')
        descripcion = _descripcion_estado(c, enviado)
        fecha = (v.parse_fecha(c.get('fecha_factura')) or v.parse_fecha(c.get('fecha_contable')) or ahora)
        importe = v.parse_monto(c.get('importe_factura')) or 0.0
        nombre = str(c.get('nombre_proveedor') or '').strip() or '(sin nombre)'

        factura_id = conn.execute(
            'INSERT INTO "Factura" ("id", "nroFactura", "nombreProveedor", "importeFactura", '
            '"fechaFactura", "estadoFlexfield", "descripcionEstado", "createdAt", "updatedAt") '
            'VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) '
            'ON CONFLICT ("nroFactura") DO UPDATE SET '
            '"nombreProveedor" = EXCLUDED."nombreProveedor", '
            '"importeFactura" = EXCLUDED."importeFactura", '
            '"fechaFactura" = EXCLUDED."fechaFactura", '
            '"estadoFlexfield" = EXCLUDED."estadoFlexfield", '
            '"descripcionEstado" = EXCLUDED."descripcionEstado", '
            '"updatedAt" = EXCLUDED."updatedAt" '
            'RETURNING "id"',
            (_id(), nro, nombre, importe, fecha, estado, descripcion, ahora, ahora),
        ).fetchone()[0]

        conn.execute('DELETE FROM "LineaFactura" WHERE "facturaId" = %s', (factura_id,))
        for i, l in enumerate(lineas_por_doc.get(nro, []), start=1):
            try:
                nro_linea = int(float(l.get('nro_linea') or i))
            except (TypeError, ValueError):
                nro_linea = i
            texto = str(l.get('descripcion') or '').strip() or '(sin descripcion)'
            conn.execute(
                'INSERT INTO "LineaFactura" ("id", "nroLinea", "descripcion", "montoLinea", "facturaId") '
                'VALUES (%s, %s, %s, %s, %s)',
                (_id(), nro_linea, texto[:500], v.parse_monto(l.get('monto_linea')) or 0.0, factura_id),
            )

    # Errores: se reemplazan los de los documentos de esta corrida
    nros_con_hallazgos = nros_documentos | {h['nro_factura'] for h in hallazgos}
    for nro in nros_con_hallazgos:
        conn.execute('DELETE FROM "ErrorETL" WHERE "nroFactura" = %s', (nro,))
    for h in hallazgos:
        prefijo = f'[{h["nivel"]}] ' + (f'Linea {h["nro_linea"]}: ' if h['nro_linea'] else '')
        conn.execute(
            'INSERT INTO "ErrorETL" ("id", "nroFactura", "motivo", "fecha") VALUES (%s, %s, %s, %s)',
            (_id(), h['nro_factura'] or '(sin numero)', (prefijo + h['detalle'])[:1000], ahora),
        )

    conn.commit()
    logger.info(f'Panel: {len(nros_documentos)} documentos y {len(hallazgos)} hallazgos publicados.')
    return len(nros_documentos)


def publicar_respuestas_erp(conn, registros):
    """registros: lista de {nro_factura, estado, detalle} leidos de los .out del ERP."""
    ahora = datetime.now()
    for r in registros:
        estado = str(r.get('estado', '')).strip().upper()
        estado_erp = ('CONTABILIZADO' if estado in ('OK', 'SUCCESS', 'ACCEPTED', 'PROCESADO')
                      else 'RECHAZADO_ERP' if estado in ('ERROR', 'REJECTED', 'FAILED', 'RECHAZADO')
                      else estado or 'EN_PROCESO')
        conn.execute('DELETE FROM "RespuestaERP" WHERE "nroFactura" = %s', (r['nro_factura'],))
        conn.execute(
            'INSERT INTO "RespuestaERP" ("id", "nroFactura", "estadoErp", "fechaRespuesta") '
            'VALUES (%s, %s, %s, %s)',
            (_id(), r['nro_factura'], estado_erp, ahora),
        )
    conn.commit()
    logger.info(f'Panel: {len(registros)} respuestas del ERP publicadas.')


def registrar_control(conn, estado, registros, duracion_ms):
    conn.execute(
        'INSERT INTO "ControlETL" ("id", "fechaEjecucion", "estado", "registrosProcesados", "duracionMs") '
        'VALUES (%s, %s, %s, %s, %s)',
        (_id(), datetime.now(), estado, int(registros), int(duracion_ms)),
    )
    conn.commit()


def _descripcion_estado(c, enviado=True):
    mensajes = c.get('_mensajes') or []
    estado = c.get('estado_flexfield')
    if estado == v.VALIDO:
        return ('Validacion exitosa: enviado al ERP' if enviado
                else 'Validacion exitosa: NO enviado (fallo la transferencia al ERP)')
    errores = [t for n, t in mensajes if n == v.ERROR]
    advertencias = [t for n, t in mensajes if n == v.ADVERTENCIA]
    if estado == v.ERROR:
        texto = 'Retenido, no enviado al ERP: ' + ' | '.join(errores)
    else:
        prefijo = 'Enviado al ERP con observaciones: ' if enviado else 'Con observaciones, NO enviado (fallo la transferencia): '
        texto = prefijo + ' | '.join(advertencias)
    return texto[:1000]
