# coding: utf-8
# =============================================================================
# procesador_out_erp.py - Lee las respuestas (.out) que deja el ERP
#
# Version: 2.0
#
# CAMBIOS v2.0:
#   - Configuracion via config_etl (rutas absolutas, ya no depende de la
#     carpeta desde donde se ejecuta).
#   - paramiko y mysql.connector se importan solo en modo produccion, asi el
#     modo demo funciona sin esas dependencias ni servidores.
#   - Nuevo procesar_out_local(): lee los .out desde una carpeta local
#     (ERP simulado de la demo) con los mismos parsers que produccion.
#   - Las funciones retornan los registros leidos para publicarlos en el panel.
# =============================================================================
import logging
import os
import re
from io import StringIO

import pandas as pd

from config_etl import CONFIG, ETL_DIR

logger = logging.getLogger(__name__)

RUTA_OUT_LOCAL = os.path.join(ETL_DIR, 'data', 'out')


# =============================================================================
# PRODUCCION: descarga por SFTP y actualiza MySQL
# =============================================================================

def procesar_out_erp():
    """Descarga los .out nuevos del SFTP del ERP y actualiza MySQL. Retorna registros."""
    import mysql.connector

    logger.info('=== PROCESADOR OUT ERP: Iniciando ===')
    os.makedirs(RUTA_OUT_LOCAL, exist_ok=True)
    archivos = _descargar_out_sftp()
    logger.info(f'Total descargados esta ejecucion: {len(archivos)}')
    if not archivos:
        return []

    try:
        conn = mysql.connector.connect(**CONFIG['mysql'])
    except Exception as e:
        logger.error(f'No se pudo conectar a MySQL para procesar .out: {e}')
        return []

    todos = []
    try:
        for ruta_local in archivos:
            registros = leer_archivo_out(ruta_local)
            _actualizar_mysql(conn, registros)
            _registrar_procesado(RUTA_OUT_LOCAL, os.path.basename(ruta_local))
            todos.extend(registros)
        conn.commit()
    finally:
        conn.close()
        logger.info('=== PROCESADOR OUT ERP: Fin ===')
    return todos


def _descargar_out_sftp():
    import paramiko

    sftp_cfg = CONFIG['sftp']
    ya_procesados = _leer_registro_procesados(RUTA_OUT_LOCAL)
    cliente, sftp, descargados = None, None, []
    try:
        cliente = paramiko.SSHClient()
        cliente.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        cliente.connect(hostname=sftp_cfg['host'], port=sftp_cfg['port'],
                        username=sftp_cfg['user'], password=sftp_cfg['password'], timeout=30)
        sftp = cliente.open_sftp()
        remota = sftp_cfg.get('ruta_entrada', '/out').rstrip('/')
        for nombre in sftp.listdir(remota):
            if not nombre.lower().endswith('.out') or nombre in ya_procesados:
                continue
            ruta_local = os.path.join(RUTA_OUT_LOCAL, nombre)
            try:
                sftp.get(f'{remota}/{nombre}', ruta_local)
                descargados.append(ruta_local)
                logger.info(f'Descargado: {nombre}')
            except Exception as e:
                logger.error(f'Error descargando {nombre}: {e}')
    except Exception as e:
        logger.error(f'Error SFTP en procesador .out: {e}')
    finally:
        if sftp:
            sftp.close()
        if cliente:
            cliente.close()
    return descargados


def _actualizar_mysql(conn, registros):
    cursor = conn.cursor()
    actualizados = 0
    for reg in registros:
        estado = reg['estado'].upper()
        if estado in ('OK', 'SUCCESS', 'ACCEPTED', 'PROCESADO'):
            estado_db = 'PROCESADO_OK'
        elif estado in ('ERROR', 'REJECTED', 'FAILED', 'RECHAZADO'):
            estado_db = 'PROCESADO_ERROR'
        else:
            estado_db = f'PROCESADO_{estado}' if estado else 'PROCESADO'
        try:
            cursor.execute(
                'UPDATE Cabecera SET estado_flexfield = %s, advertencia_flexfield = %s '
                'WHERE nro_factura = %s', (estado_db, reg['detalle'], reg['nro_factura']))
            actualizados += cursor.rowcount
        except Exception as e:
            logger.error(f'Error actualizando {reg["nro_factura"]}: {e}')
    logger.info(f'MySQL: {actualizados} documentos actualizados con la respuesta del ERP')


# =============================================================================
# DEMO: lee los .out desde una carpeta local (ERP simulado)
# =============================================================================

def procesar_out_local(carpeta_out):
    """Lee todos los .out no procesados de una carpeta local. Retorna registros."""
    if not os.path.isdir(carpeta_out):
        return []
    ya_procesados = _leer_registro_procesados(carpeta_out)
    todos = []
    for nombre in sorted(os.listdir(carpeta_out)):
        if not nombre.lower().endswith('.out') or nombre in ya_procesados:
            continue
        registros = leer_archivo_out(os.path.join(carpeta_out, nombre))
        todos.extend(registros)
        _registrar_procesado(carpeta_out, nombre)
    logger.info(f'Respuestas del ERP leidas: {len(todos)} registros')
    return todos


# =============================================================================
# PARSERS (comunes a demo y produccion)
# =============================================================================

def leer_archivo_out(ruta_local):
    nombre = os.path.basename(ruta_local)
    try:
        with open(ruta_local, 'r', encoding='utf-8-sig', errors='replace') as f:
            contenido = f.read()
    except Exception as e:
        logger.error(f'No se pudo leer {ruta_local}: {e}')
        return []
    registros = _parsear_out_csv(contenido) or _parsear_out_texto(contenido)
    if not registros:
        logger.warning(f'{nombre}: no se encontraron registros parseables')
    registros = [
        {'nro_factura': str(r.get('nro_factura', '')).strip(),
         'estado': str(r.get('estado', '')).strip(),
         'detalle': str(r.get('detalle', '')).strip()}
        for r in registros if str(r.get('nro_factura', '')).strip()
    ]
    logger.info(f'{nombre}: {len(registros)} registros')
    return registros


def _parsear_out_csv(contenido):
    for sep in (';', ',', '\t'):
        try:
            df = pd.read_csv(StringIO(contenido), sep=sep, dtype=str, keep_default_na=False)
        except Exception:
            continue
        if len(df.columns) < 2:
            continue
        col_nro = _buscar_columna(df.columns, ['nro_factura', 'nro factura', 'factura', 'invoice',
                                               'document', 'report', 'numero', 'number'])
        col_estado = _buscar_columna(df.columns, ['estado', 'status', 'result', 'resultado',
                                                  'error', 'response'])
        col_detalle = _buscar_columna(df.columns, ['detalle', 'detail', 'message', 'mensaje',
                                                   'error_message', 'description', 'descripcion'])
        if not col_nro or not col_estado:
            continue
        registros = [{'nro_factura': r[col_nro], 'estado': r[col_estado],
                      'detalle': r[col_detalle] if col_detalle else ''} for _, r in df.iterrows()]
        if registros:
            return registros
    return []


def _parsear_out_texto(contenido):
    """Fallback: lineas como 'REND-123: OK' o 'SOL-456 ERROR: mensaje'."""
    patron = re.compile(
        r'((?:REND|SOL|FFIJO)-[\w-]+)\s*[:\s]+\s*(OK|ERROR|SUCCESS|REJECTED|FAILED|PROCESADO)',
        re.IGNORECASE)
    registros = []
    for linea in contenido.splitlines():
        m = patron.search(linea)
        if m:
            registros.append({'nro_factura': m.group(1).strip(), 'estado': m.group(2).upper(),
                              'detalle': linea[m.end():].strip().lstrip(':').strip()})
    return registros


def _buscar_columna(columnas, candidatos):
    cols = {c.lower().replace(' ', '_').replace('-', '_'): c for c in columnas}
    for candidato in candidatos:
        cand = candidato.lower().replace(' ', '_').replace('-', '_')
        if cand in cols:
            return cols[cand]
        for norm, real in cols.items():
            if cand in norm:
                return real
    return None


def _leer_registro_procesados(carpeta):
    ruta = os.path.join(carpeta, '.procesados.txt')
    if not os.path.exists(ruta):
        return set()
    with open(ruta, 'r', encoding='utf-8') as f:
        return {linea.strip() for linea in f if linea.strip()}


def _registrar_procesado(carpeta, nombre_archivo):
    os.makedirs(carpeta, exist_ok=True)
    with open(os.path.join(carpeta, '.procesados.txt'), 'a', encoding='utf-8') as f:
        f.write(nombre_archivo + '\n')
