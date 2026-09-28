# coding: utf-8
# Autor: Alexabet Villasmil Reyes
# Version: 1.1 (soporte SFTP + actualizacion MySQL + archivos procesados)
# =============================================================================
# procesador_out_erp.py  -  Procesador de respuestas .out del ERP
# Lee los archivos de respuesta que el ERP deja en el servidor SFTP,
# los descarga, parsea el resultado y actualiza el estado de los documentos
# en la tabla MySQL.
#
# FLUJO:
#   1. Conectar al SFTP
#   2. Listar archivos .out en la carpeta de salida del ERP
#   3. Descargar cada .out nuevo (que no se haya procesado antes)
#   4. Parsear el .out: buscar nro_factura + estado (OK / ERROR + mensaje)
#   5. Actualizar tabla Cabecera en MySQL con estado_erp y detalle_erp
#   6. Mover el .out procesado a la carpeta /out/procesados/
#
# FORMATO ESPERADO DEL ARCHIVO .out:
#   El ERP devuelve un CSV o texto con al menos:
#   - Numero de factura/documento
#   - Estado: "OK", "SUCCESS", "ERROR", "REJECTED", etc.
#   - Mensaje de error (si aplica)
#   El parser es flexible: busca patrones comunes y puede extenderse.
# =============================================================================

import os
import logging
import yaml
import paramiko
import mysql.connector
import pandas as pd
from io import StringIO
from datetime import datetime

logger = logging.getLogger(__name__)

# Carga configuracion
with open('config/config.yaml', 'r', encoding='utf-8') as _f:
    _CFG = yaml.safe_load(_f)

_SFTP_CFG  = _CFG['sftp']
_MYSQL_CFG = _CFG['mysql']

# Carpeta local donde se descargan los .out temporalmente
RUTA_OUT_LOCAL = 'data/out'


# =============================================================================
# FUNCION PRINCIPAL: procesar_out_erp
# =============================================================================
def procesar_out_erp():
    """
    Descarga y procesa todos los archivos .out nuevos del servidor SFTP del ERP.
    Actualiza el estado de cada documento en MySQL.
    """
    logger.info('=== PROCESADOR OUT ERP: Iniciando ===')

    os.makedirs(RUTA_OUT_LOCAL, exist_ok=True)  # Crear carpeta local si no existe

    # --- Paso 1: Conectar SFTP y descargar .out nuevos ---
    archivos_descargados = _descargar_out_sftp()
    logger.info(f'Total descargados esta ejecucion: {len(archivos_descargados)}')

    if not archivos_descargados:
        logger.info('No hay archivos .out nuevos para procesar.')
        return

    # --- Paso 2: Conectar MySQL ---
    try:
        conn = mysql.connector.connect(**_MYSQL_CFG)
    except Exception as e:
        logger.error(f'No se pudo conectar a MySQL para procesar .out: {e}')
        return

    try:
        # --- Paso 3: Procesar cada archivo descargado ---
        for ruta_local in archivos_descargados:
            try:
                _procesar_archivo_out(ruta_local, conn)
            except Exception as e:
                logger.error(f'Error procesando {ruta_local}: {e}')
        conn.commit()
    finally:
        conn.close()
        logger.info('=== PROCESADOR OUT ERP: Fin ===')


# =============================================================================
# FUNCIONES INTERNAS
# =============================================================================

def _descargar_out_sftp():
    """
    Conecta al SFTP, lista los .out en la carpeta de salida del ERP y
    descarga los que no se han procesado aun.
    Retorna lista de rutas locales de los archivos descargados.
    """
    cliente = None
    sftp    = None
    descargados = []

    # Archivos ya procesados en ejecuciones anteriores (para no reprocesarlos)
    ya_procesados = _leer_registro_procesados()

    try:
        cliente = paramiko.SSHClient()
        cliente.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        cliente.connect(
            hostname = _SFTP_CFG['host'],
            port     = _SFTP_CFG['port'],
            username = _SFTP_CFG['user'],
            password = _SFTP_CFG['password'],
            timeout  = 30,
        )
        sftp = cliente.open_sftp()

        # Carpeta donde el ERP deja los archivos de respuesta
        ruta_out_remota = _SFTP_CFG.get('ruta_entrada', '/out').rstrip('/')

        try:
            archivos = sftp.listdir(ruta_out_remota)
        except Exception as e:
            logger.warning(f'No se pudo listar {ruta_out_remota}: {e}')
            return []

        archivos_out = [a for a in archivos if a.lower().endswith('.out')]
        logger.info(f'Archivos .out encontrados en SFTP: {len(archivos_out)}')

        for nombre in archivos_out:
            if nombre in ya_procesados:
                logger.info(f'Ya procesado anteriormente: {nombre}')
                continue

            ruta_remota = f'{ruta_out_remota}/{nombre}'
            ruta_local  = os.path.join(RUTA_OUT_LOCAL, nombre)

            try:
                sftp.get(ruta_remota, ruta_local)  # Descarga el archivo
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


def _procesar_archivo_out(ruta_local, conn):
    """
    Parsea un archivo .out del ERP y actualiza MySQL con el resultado.
    El ERP puede devolver CSV con ; o texto delimitado - se intentan ambos.
    """
    nombre_archivo = os.path.basename(ruta_local)
    logger.info(f'Procesando: {nombre_archivo}')

    try:
        with open(ruta_local, 'r', encoding='utf-8-sig', errors='replace') as f:
            contenido = f.read()
    except Exception as e:
        logger.error(f'No se pudo leer {ruta_local}: {e}')
        return

    # Intentar parsear como CSV con ; (formato mas comun del ERP)
    registros = _parsear_out_csv(contenido)

    if not registros:
        # Fallback: parsear como texto plano linea por linea
        registros = _parsear_out_texto(contenido)

    if not registros:
        logger.warning(f'{nombre_archivo}: no se encontraron registros parseables')
        _registrar_procesado(nombre_archivo)
        return

    # Actualizar MySQL con cada resultado
    cursor = conn.cursor()
    actualizados = 0
    for reg in registros:
        nro     = reg.get('nro_factura', '').strip()
        estado  = reg.get('estado', '').strip().upper()
        detalle = reg.get('detalle', '').strip()

        if not nro:
            continue

        # Normalizar estado: varios textos posibles del ERP
        if estado in ('OK', 'SUCCESS', 'ACCEPTED', 'PROCESADO'):
            estado_db = 'PROCESADO_OK'
        elif estado in ('ERROR', 'REJECTED', 'FAILED', 'RECHAZADO'):
            estado_db = 'PROCESADO_ERROR'
        else:
            estado_db = f'PROCESADO_{estado}' if estado else 'PROCESADO'

        try:
            # Actualiza la cabecera con el estado que dio el ERP
            cursor.execute(
                'UPDATE Cabecera SET estado_flexfield = %s, advertencia_flexfield = %s '
                'WHERE nro_factura = %s',
                (estado_db, detalle, nro)
            )
            if cursor.rowcount > 0:
                actualizados += 1
                logger.info(f'{nro}: {estado_db} - {detalle[:80] if detalle else ""}')
            else:
                logger.warning(f'{nro}: no encontrado en Cabecera para actualizar')
        except Exception as e:
            logger.error(f'Error actualizando {nro}: {e}')

    logger.info(f'{nombre_archivo}: {actualizados} documentos actualizados en MySQL')
    _registrar_procesado(nombre_archivo)


def _parsear_out_csv(contenido):
    """
    Intenta parsear el contenido como CSV separado por ; o ,
    Busca columnas que contengan el nro de factura y el estado.
    """
    registros = []
    separadores = [';', ',', '\t']  # Intentar en orden de probabilidad

    for sep in separadores:
        try:
            df = pd.read_csv(
                StringIO(contenido),
                sep=sep,
                dtype=str,
                encoding='utf-8',
                keep_default_na=False,
            )
            if len(df.columns) < 2:
                continue  # No es un CSV valido con este separador

            # Buscar la columna que tiene el nro de factura
            col_nro = _buscar_columna(df.columns, [
                'nro_factura', 'nro factura', 'factura', 'invoice', 'document',
                'report', 'numero', 'number'
            ])
            col_estado = _buscar_columna(df.columns, [
                'estado', 'status', 'result', 'resultado', 'error', 'response'
            ])
            col_detalle = _buscar_columna(df.columns, [
                'detalle', 'detail', 'message', 'mensaje', 'error_message',
                'description', 'descripcion'
            ])

            if not col_nro or not col_estado:
                continue  # No tiene las columnas minimas

            for _, row in df.iterrows():
                registros.append({
                    'nro_factura': row.get(col_nro, ''),
                    'estado'     : row.get(col_estado, ''),
                    'detalle'    : row.get(col_detalle, '') if col_detalle else '',
                })
            if registros:
                logger.info(f'Parseado como CSV con sep={repr(sep)}: {len(registros)} registros')
                return registros

        except Exception:
            continue

    return registros


def _parsear_out_texto(contenido):
    """
    Fallback: parsea el .out linea por linea buscando patrones comunes.
    Busca lineas como: "REND-123: OK" o "SOL-456 ERROR: mensaje"
    """
    import re
    registros = []
    patron = re.compile(
        r'((?:REND|SOL|FFIJO)-[\w-]+)\s*[:\s]+\s*(OK|ERROR|SUCCESS|REJECTED|FAILED|PROCESADO)',
        re.IGNORECASE
    )
    for linea in contenido.splitlines():
        m = patron.search(linea)
        if m:
            nro    = m.group(1).strip()
            estado = m.group(2).strip().upper()
            # El detalle es el resto de la linea despues del estado
            detalle = linea[m.end():].strip().lstrip(':').strip()
            registros.append({'nro_factura': nro, 'estado': estado, 'detalle': detalle})

    if registros:
        logger.info(f'Parseado como texto plano: {len(registros)} registros')
    return registros


def _buscar_columna(columnas, candidatos):
    """
    Busca en la lista de columnas del DataFrame una que coincida con
    alguno de los nombres candidatos (case-insensitive, con espacios y guiones).
    Retorna el nombre real de la columna o None si no encuentra.
    """
    cols_lower = {c.lower().replace(' ', '_').replace('-', '_'): c for c in columnas}
    for candidato in candidatos:
        cand_norm = candidato.lower().replace(' ', '_').replace('-', '_')
        if cand_norm in cols_lower:
            return cols_lower[cand_norm]
        # Busqueda parcial
        for col_norm, col_real in cols_lower.items():
            if cand_norm in col_norm:
                return col_real
    return None


def _leer_registro_procesados():
    """
    Lee el archivo local que registra que .out ya fueron procesados.
    Evita reprocesar el mismo archivo en ejecuciones sucesivas.
    """
    ruta = os.path.join(RUTA_OUT_LOCAL, '.procesados.txt')
    if not os.path.exists(ruta):
        return set()
    with open(ruta, 'r', encoding='utf-8') as f:
        return {linea.strip() for linea in f if linea.strip()}


def _registrar_procesado(nombre_archivo):
    """Agrega el nombre del archivo al registro de procesados."""
    ruta = os.path.join(RUTA_OUT_LOCAL, '.procesados.txt')
    with open(ruta, 'a', encoding='utf-8') as f:
        f.write(f'{nombre_archivo}\n')