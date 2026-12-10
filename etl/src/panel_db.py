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
#
# CAMBIOS v2.0 (portal del rendidor):
#   - "Factura"."rutRendidor": cada documento guarda el RUT de quien rinde,
#     para que el portal muestre a cada trabajador solo lo suyo.
#   - publicar_catalogo(): publica las combinaciones contables en
#     "CombinacionContable" (las usa el formulario de nueva rendicion).
#   - leer_rendiciones_portal() / marcar_portal_procesadas(): las rendiciones
#     ingresadas en el portal ("RendicionPortal") entran al ETL como un
#     sistema de origen mas y se validan con las mismas reglas.
#
# CAMBIOS v2.1:
#   - Las fechas de registro (corridas, errores, respuestas, procesadas) se
#     guardan en UTC, como las guarda Prisma. Antes se usaba la hora local del
#     equipo que corre el ETL, y el panel mostraba la ultima corrida "hace 3 h"
#     recien ejecutada (Chile, UTC-3).
#
# CAMBIOS v2.2 (rendiciones visibles al instante):
#   - El panel publica cada rendicion del portal como documento PENDIENTE en
#     cuanto el trabajador la envia (DESCRIPCION_RECIBIDA en el frontend), para que
#     Contabilidad la apruebe o rechace sin esperar al ETL. El ETL la reemplaza
#     con su resultado como a cualquier documento.
#   - publicar_validacion() ya no sobrescribe una decision manual de
#     Contabilidad ("Aprobado manualmente" / "Rechazado manualmente"): antes
#     cada corrida la devolvia al estado que calculo el validador.
# =============================================================================
import logging
import os
import sqlite3
import uuid
from datetime import date, datetime, timezone
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

import pandas as pd

import validador_flexfield as v


# Textos que escribe el panel al aprobar/rechazar a mano. Deben coincidir con
# frontend/src/pages/api/facturas/actualizar-estado.ts.
DESCRIPCIONES_MANUALES = ('Aprobado manualmente', 'Rechazado manualmente')


def _ahora():
    """Hora actual en UTC sin zona: el formato de las columnas DateTime de Prisma."""
    return datetime.now(timezone.utc).replace(tzinfo=None)

logger = logging.getLogger(__name__)

ESTADO_PANEL = {v.VALIDO: 'APROBADO', v.ADVERTENCIA: 'PENDIENTE', v.ERROR: 'RECHAZADO'}

# Esquema equivalente a frontend/prisma/migrations (solo para el modo SQLite)
_DDL_SQLITE = [
    '''CREATE TABLE IF NOT EXISTS "Factura" (
        "id" TEXT PRIMARY KEY, "nroFactura" TEXT NOT NULL UNIQUE,
        "nombreProveedor" TEXT NOT NULL, "importeFactura" REAL NOT NULL,
        "fechaFactura" TIMESTAMP NOT NULL, "estadoFlexfield" TEXT NOT NULL DEFAULT 'PENDIENTE',
        "descripcionEstado" TEXT NOT NULL, "rutRendidor" TEXT, "createdAt" TIMESTAMP NOT NULL,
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
    '''CREATE TABLE IF NOT EXISTS "CombinacionContable" (
        "compania" TEXT NOT NULL, "cuenta" TEXT NOT NULL, "centroCosto" TEXT NOT NULL,
        "vigente" BOOLEAN NOT NULL, PRIMARY KEY ("compania", "cuenta", "centroCosto"))''',
    '''CREATE TABLE IF NOT EXISTS "RendicionPortal" (
        "id" TEXT PRIMARY KEY, "numero" INTEGER NOT NULL UNIQUE, "usuarioId" TEXT NOT NULL,
        "rut" TEXT NOT NULL, "nombre" TEXT NOT NULL, "fechaDocumento" TIMESTAMP NOT NULL,
        "descripcion" TEXT NOT NULL, "anticipo" TEXT, "total" REAL NOT NULL,
        "estado" TEXT NOT NULL DEFAULT 'ENVIADA', "creadaEn" TIMESTAMP NOT NULL,
        "procesadaEn" TIMESTAMP)''',
    '''CREATE TABLE IF NOT EXISTS "LineaRendicionPortal" (
        "id" TEXT PRIMARY KEY,
        "rendicionId" TEXT NOT NULL REFERENCES "RendicionPortal"("id") ON DELETE CASCADE,
        "nroLinea" INTEGER NOT NULL, "fecha" TIMESTAMP NOT NULL, "tipoGasto" TEXT NOT NULL,
        "cuenta" TEXT NOT NULL, "centroCosto" TEXT NOT NULL, "descripcion" TEXT NOT NULL,
        "nroComprobante" TEXT NOT NULL, "conIva" BOOLEAN NOT NULL, "neto" REAL NOT NULL,
        "iva" REAL NOT NULL, "total" REAL NOT NULL)''',
]

# Bases SQLite creadas con una version anterior: columnas agregadas despues
_ALTER_SQLITE = ['ALTER TABLE "Factura" ADD COLUMN "rutRendidor" TEXT']

# Imputacion de las lineas de IVA de las rendiciones del portal (igual que rinde_gastos.py)
CUENTA_IVA = '110221020'
# Numero con el formato de Rinde Gastos (REND-); las del portal parten en 3001
# para no chocar con las de la plataforma
PREFIJO_PORTAL = 'REND-'
BASE_NRO_PORTAL = 3000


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
            for alter in _ALTER_SQLITE:
                try:
                    self.conn.execute(alter)
                except sqlite3.OperationalError:
                    pass   # la columna ya existe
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
    ahora = _ahora()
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
        rut = _rut_normalizado(c.get('nro_proveedor'))

        factura_id = conn.execute(
            'INSERT INTO "Factura" ("id", "nroFactura", "nombreProveedor", "importeFactura", '
            '"fechaFactura", "estadoFlexfield", "descripcionEstado", "rutRendidor", "createdAt", "updatedAt") '
            'VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) '
            'ON CONFLICT ("nroFactura") DO UPDATE SET '
            '"nombreProveedor" = EXCLUDED."nombreProveedor", '
            '"importeFactura" = EXCLUDED."importeFactura", '
            '"fechaFactura" = EXCLUDED."fechaFactura", '
            # Una decision manual de Contabilidad se respeta (ver CAMBIOS v2.2)
            '"estadoFlexfield" = CASE WHEN "Factura"."descripcionEstado" IN (%s, %s) '
            'THEN "Factura"."estadoFlexfield" ELSE EXCLUDED."estadoFlexfield" END, '
            '"descripcionEstado" = CASE WHEN "Factura"."descripcionEstado" IN (%s, %s) '
            'THEN "Factura"."descripcionEstado" ELSE EXCLUDED."descripcionEstado" END, '
            '"rutRendidor" = EXCLUDED."rutRendidor", '
            '"updatedAt" = EXCLUDED."updatedAt" '
            'RETURNING "id"',
            (_id(), nro, nombre, importe, fecha, estado, descripcion, rut, ahora, ahora,
             *DESCRIPCIONES_MANUALES, *DESCRIPCIONES_MANUALES),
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
    ahora = _ahora()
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
        (_id(), _ahora(), estado, int(registros), int(duracion_ms)),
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


# =============================================================================
# PORTAL DEL RENDIDOR
# =============================================================================

def _rut_normalizado(valor):
    """'12.345.678-k' -> '12345678-K' ; vacio -> None. Asi se compara con User.rut."""
    if v._vacio(valor):
        return None
    return str(valor).replace('.', '').replace(' ', '').upper() or None


def publicar_catalogo(conn, catalogo):
    """
    Reemplaza "CombinacionContable" con el catalogo usado en la validacion.
    catalogo: dict {(seg1, seg2, seg3) normalizados: vigente}. Se publica con
    el formato del CSV maestro (compania '01', centro de costo '00').
    """
    if not catalogo:
        return 0
    conn.execute('DELETE FROM "CombinacionContable"')
    for (seg1, seg2, seg3), vigente in catalogo.items():
        conn.execute(
            'INSERT INTO "CombinacionContable" ("compania", "cuenta", "centroCosto", "vigente") '
            'VALUES (%s, %s, %s, %s)',
            (seg1.zfill(2), seg2, seg3.zfill(2), bool(vigente)),
        )
    conn.commit()
    logger.info(f'Panel: catalogo contable publicado ({len(catalogo)} combinaciones).')
    return len(catalogo)


def _a_fecha(valor):
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    return datetime.fromisoformat(str(valor)[:19].replace('T', ' ')).date()


def nro_portal(numero):
    """1 -> 'REND-3001' (el mismo numero que muestra el portal)."""
    return f'{PREFIJO_PORTAL}{BASE_NRO_PORTAL + int(numero)}'


def leer_rendiciones_portal(conn):
    """
    Lee las rendiciones del portal que no estan anuladas y las convierte al
    formato interno del ETL (mismas columnas que data/demo/*.csv).
    Un gasto con IVA genera dos lineas: el neto en su cuenta de gasto y el IVA
    en la cuenta de IVA credito fiscal, como hace rinde_gastos.py.
    Retorna (df_cab, df_lin, numeros_leidos).
    """
    from generar_csv_demo import _cabecera, _linea   # mismo layout que la demo

    try:
        rendiciones = conn.execute(
            'SELECT "id", "numero", "rut", "nombre", "fechaDocumento", "descripcion", "anticipo", "total" '
            'FROM "RendicionPortal" WHERE "estado" <> %s ORDER BY "numero"', ('ANULADA',),
        ).fetchall()
    except Exception as e:   # la tabla aun no existe (migracion no aplicada)
        logger.warning(f'Portal: no se pudieron leer rendiciones ({e}).')
        conn.rollback()
        return pd.DataFrame(), pd.DataFrame(), []

    cabeceras, lineas, numeros = [], [], []
    for (rid, numero, rut, nombre, fecha_doc, descripcion, anticipo, total) in rendiciones:
        nro = nro_portal(numero)
        cab = _cabecera(nro, 'ER', _a_fecha(fecha_doc), rut, nombre, int(round(total)),
                        descripcion, anticipo or '')
        cab['origen'] = 'PORTAL'
        cabeceras.append(cab)
        numeros.append(numero)
        filas = conn.execute(
            'SELECT "fecha", "cuenta", "centroCosto", "descripcion", "conIva", "neto", "iva", "total", '
            '"nroComprobante" FROM "LineaRendicionPortal" WHERE "rendicionId" = %s ORDER BY "nroLinea"',
            (rid,),
        ).fetchall()
        n = 0
        for (fecha, cuenta, ceco, desc, con_iva, neto, iva, total_l, comprobante) in filas:
            texto = f'{desc} (doc. {comprobante})' if comprobante else desc
            n += 1
            monto = neto if con_iva else total_l
            lineas.append(_linea(nro, rut, n, int(round(monto)), _a_fecha(fecha), texto, cuenta, ceco))
            if con_iva and iva:
                n += 1
                lineas.append(_linea(nro, rut, n, int(round(iva)), _a_fecha(fecha), f'[IVA] {desc}',
                                     CUENTA_IVA, ceco))

    if numeros:
        logger.info(f'Portal: {len(numeros)} rendicion(es) ingresada(s) por los trabajadores ({len(lineas)} lineas).')
    return pd.DataFrame(cabeceras, dtype=str), pd.DataFrame(lineas, dtype=str), numeros


def marcar_portal_procesadas(conn, numeros):
    """Marca como PROCESADA las rendiciones del portal que entraron a esta corrida."""
    if not numeros:
        return
    ahora = _ahora()
    for numero in numeros:
        conn.execute(
            'UPDATE "RendicionPortal" SET "estado" = %s, "procesadaEn" = COALESCE("procesadaEn", %s) '
            'WHERE "numero" = %s AND "estado" <> %s',
            ('PROCESADA', ahora, numero, 'ANULADA'),
        )
    conn.commit()
