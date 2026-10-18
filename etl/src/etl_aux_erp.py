# coding: utf-8
# =============================================================================
# ETL AUX ERP - RindeGastos
# Flujo completo: API v1+v2 -> Normalizar -> Validar -> MySQL -> CSV -> SFTP -> ERP
#
# Version: 8.3
# Autor: Alexabet Villasmil
#
# CAMBIOS v8.3 respecto a v8.2:
#
#    FIX - Descripciones truncadas a 200 caracteres:
#      El ERP destino soporta un máximo de 200 caracteres en los campos de
#      descripción tanto de cabecera como de líneas. La función limpiar()
#      ahora aplica [:200] al resultado final de tipo string, garantizando
#      que ningún valor de texto supere ese límite antes de ser insertado
#      en MySQL o escrito en los CSV de salida.
#
# CAMBIOS v8.2 respecto a v8.1:
#
#    FIX - seg6_temporadas se pisaba con el ano actual:
#      Los replace({'0': _ANO_ACTUAL, '': _ANO_ACTUAL}) en generar_csv_salida
#      sobreescribian valores validos como '0000' (sin temporada declarada)
#      y potencialmente valores reales que llegaban como '0' desde el API.
#      Solucion: solo se rellena si el valor es genuinamente nulo (None/nan/vacio),
#      nunca se toca '0000' ni ningun valor numerico ya asignado.
# =============================================================================

# ─────────────────────────────────────────────────────────────────────────────
# IMPORTACIONES
# Librerías estándar del sistema operativo, expresiones regulares y tiempo
# Librerías de terceros para configuración YAML, logs, planificación de tareas,
# manejo de datos tabulares, conexión MySQL y transferencia SFTP
# Módulos propios del proyecto para extracción API, validación y post-proceso ERP
# ─────────────────────────────────────────────────────────────────────────────
import os
import re
import time
import yaml
import logging
import schedule
import pandas as pd
import mysql.connector
import paramiko

from datetime import datetime
from rinde_gastos import generar_csvs_desde_api
import validador_flexfield as validador
import procesador_out_erp


# =============================================================================
# LOGGING
# Configura el sistema de registro de eventos del ETL.
# Crea el directorio 'logs/' si no existe, luego establece dos salidas simultáneas:
#   - Archivo físico 'logs/etl.log' en UTF-8 para auditoría permanente
#   - Consola (stdout) para monitoreo en tiempo real durante ejecución
# El formato incluye timestamp, nivel de severidad y mensaje descriptivo.
# =============================================================================
os.makedirs('logs', exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler('logs/etl.log', encoding='utf-8'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)


# =============================================================================
# CONFIGURACION
# Lee el archivo config/config.yaml que centraliza todas las credenciales y
# parámetros del sistema: conexión MySQL, datos SFTP y configuración del negocio.
# Las variables globales MYSQL y SFTP son diccionarios listos para usar en
# mysql.connector.connect() y en la sesión Paramiko respectivamente.
# Las rutas RUTA_* definen los paths de los CSV intermedios de entrada/salida.
# _ANO_ACTUAL se usa como valor por defecto en el segmento de temporadas (seg6).
# Las constantes _COLS_VACIAS_CAB y _COLS_VACIAS_LIN definen qué columnas del
# ERP deben dejarse vacías en el CSV final (no rellenarse con '0').
# =============================================================================
with open('config/config.yaml', 'r', encoding='utf-8') as f:
    CONFIG = yaml.safe_load(f)

MYSQL = CONFIG['mysql']
SFTP  = CONFIG['sftp']

RUTA_CABECERA_API    = 'data/entrada/cabecera.csv' # que pasa si no existe este archivo? se cae el proceso?
RUTA_LINEAS_API      = 'data/entrada/lineas.csv' # y esto en que sftp se va a insert
RUTA_CABECERA_SALIDA = 'data/salida/cabecera_erp.csv' # y esto en que sftp se va a insertar?
RUTA_LINEAS_SALIDA   = 'data/salida/lineas_erp.csv' #

_ANO_ACTUAL = str(datetime.now().year)

# Columnas de cabecera que el ERP espera vacías (no se rellenan con ceros ni valores por defecto)
_COLS_VACIAS_CAB = {
    'Numero OC',
    'Número OC',
    'Fecha Vencimiento',
    'Sub.Tipo Documento',
    'Fecha Recepcion Factura',
    '26 - ATTRIBUTE_CATEGORY',
    '27 - ATTRIBUTE1',
    '28 - ATTRIBUTE2',
    '29 - ATTRIBUTE3',
    '30 - ATTRIBUTE4',
    '31 - ATTRIBUTE5',
    '41 - ATTRIBUTE15',
    'Nro Anticipo',
    'Monto Aplicado Anticipo',
}

# Columnas de líneas que el ERP espera vacías (no se rellenan con ceros ni valores por defecto)
_COLS_VACIAS_LIN = {
    'Fecha Contable',
    'Número OC',
    'Grupo Retencion',
    '38 - ATTRIBUTE_CATEGORY',
    '39 - ATTRIBUTE1',
    'Numero Recepcion',
    'Flag Monto Incluye Impuesto',
}


# =============================================================================
# HELPERS
# Funciones utilitarias reutilizadas a lo largo de todo el módulo.
# =============================================================================

def limpiar(val, tipo='str'):
    """
    Limpia y normaliza un valor individual antes de enviarlo a MySQL o al CSV.

    Pasos que realiza:
      1. Detecta nulos lógicos: None, string vacío, 'nan', 'none', 'nat' → devuelve
         0 (si tipo='num') o None (si tipo='str').
      2. Convierte a string y elimina tabulaciones (\\t), saltos de línea (\\n \\r)
         reemplazándolos por espacios.
      3. Colapsa espacios múltiples y aplica strip().
      4. Si tipo='num': intenta convertir a float usando punto como separador decimal.
         Si falla loguea advertencia y devuelve 0.
      5. FIX v8.3 - Si tipo='str': trunca a 200 caracteres máximo antes de retornar,
         asegurando compatibilidad con el límite del campo descripción del ERP.

    Parámetros:
      val  : valor de entrada (cualquier tipo)
      tipo : 'str' para texto (default) | 'num' para numérico

    Retorna:
      str truncado a 200 chars | float | 0 | None
    """
    # Paso 1: detectar nulos lógicos y retornar valor neutro según tipo destino
    if val is None or str(val).strip() == '' or str(val).strip().lower() in ('nan', 'none', 'nat'):
        return 0 if tipo == 'num' else None

    # Paso 2: convertir a string y limpiar caracteres de control de línea
    val_str = str(val)
    val_str = re.sub(r'[\x09\x0a\x0d]', ' ', val_str)

    # Paso 3: colapsar espacios múltiples y eliminar espacios extremos
    val_str = ' '.join(val_str.split()).strip()

    # Paso 4: conversión numérica si el destino lo requiere
    if tipo == 'num':
        try:
            return float(val_str.replace(',', '.'))
        except ValueError:
            logger.warning(f"Valor no numerico: '{val_str}', se devuelve 0")
            return 0

    # Paso 5 (FIX v8.3): truncar a 200 caracteres para respetar límite del ERP
    return val_str[:200]


def _seg_o_cero(val):
    """
    Retorna el valor limpio del segmento contable o '0' si está vacío.
    Usado para campos seg1..seg10 donde el ERP exige un valor numérico neutro
    en lugar de cadena vacía cuando no hay dato disponible.
    """
    resultado = limpiar(val, tipo='str')
    return '0' if (resultado is None or resultado == '') else resultado


def _fmt_monto_erp(val, div='CLP'):
    """
    Formatea un monto numérico según la divisa destino del ERP:
      - CLP : entero sin decimales (ej: '15000')
      - Otras: dos decimales con coma decimal (ej: '1500,50')
    Si el valor no es convertible retorna '0'.
    """
    try:
        f = float(str(val).replace(',', '.').strip())
        if str(div).strip().upper() == 'CLP':
            return str(int(round(f)))
        return f'{f:.2f}'.replace('.', ',')
    except (ValueError, AttributeError, TypeError):
        return '0'


# =============================================================================
# FUNCION: leer_csv
# Carga un archivo CSV de entrada con parámetros estrictos:
#   - Separador punto y coma (;)
#   - Codificación UTF-8 con BOM (utf-8-sig) para compatibilidad con Excel
#   - Todos los campos como string (dtype=str) para evitar conversiones automáticas
#   - keep_default_na=False para que cadenas como 'None' o 'NA' no se conviertan a NaN
# Adicionalmente elimina comillas simples de todas las columnas de texto para
# prevenir errores de sintaxis en sentencias SQL parametrizadas.
# Valida existencia física del archivo antes de intentar la lectura.
# =============================================================================
def leer_csv(ruta, nombre):
    logger.info(f'Leyendo {nombre}: {ruta}')
    if not os.path.exists(ruta):
        raise FileNotFoundError(f'Archivo no encontrado: {ruta}')
    df = pd.read_csv(
        ruta, sep=';', encoding='utf-8-sig', dtype=str, keep_default_na=False
    )
    # Elimina comillas simples para evitar errores en sentencias SQL
    df = df.apply(
        lambda col: col.str.replace("'", '', regex=False) if col.dtype == 'object' else col
    )
    logger.info(f'{nombre} leido: {len(df)} filas, {len(df.columns)} columnas')
    return df


# =============================================================================
# NORMALIZACION
# Funciones que estandarizan los DataFrames de cabecera y líneas antes de
# insertarlos en MySQL o generar los CSV de salida.
# =============================================================================

def normalizar_cabecera(df):
    """
    Estandariza el DataFrame de cabecera aplicando las siguientes transformaciones:
      1. Agrega columna FECHA_CARGA_ETL con la fecha de ejecución actual (DD/MM/YYYY).
      2. Convierte columnas de fecha (Fecha Factura, Fecha Contable y sus variantes
         en snake_case) al formato DD/MM/YYYY usando pandas con dayfirst=True.
      3. Detecta y elimina duplicados por número de factura conservando el primer
         registro encontrado, registrando en log la reducción de filas.
    """
    logger.info('Normalizando Cabecera...')
    df = df.copy()

    # Agregar columna con fecha de carga para trazabilidad
    df['FECHA_CARGA_ETL'] = datetime.now().strftime('%d/%m/%Y')

    # Normalizar todas las variantes de columnas de fecha al formato DD/MM/YYYY
    for col in ['Fecha Factura', 'fecha_factura', 'Fecha Contable', 'fecha_contable']:
        if col in df.columns:
            df[col] = pd.to_datetime(df[col], errors='coerce', dayfirst=True).dt.strftime('%d/%m/%Y')

    # Eliminar duplicados por número de factura manteniendo el primer registro
    col_nro = 'nro_factura' if 'nro_factura' in df.columns else 'Nro Factura'
    if col_nro in df.columns and df.duplicated(subset=[col_nro]).any():
        n_antes = len(df)
        df = df.drop_duplicates(subset=[col_nro], keep='first')
        logger.warning(f'Cabecera deduplicada en normalizar: {n_antes} -> {len(df)} filas')

    logger.info(f'Cabecera normalizada: {len(df)} filas')
    return df


def normalizar_lineas(df):
    """
    Estandariza el DataFrame de líneas aplicando las siguientes transformaciones:
      1. Ordena físicamente las filas por número de factura y número de línea.
      2. Reasigna correlativos de línea de forma secuencial (1, 2, 3...) por cada
         factura usando groupby + cumcount, garantizando que no haya huecos ni
         duplicados en la numeración de líneas dentro de cada documento.
    """
    logger.info('Normalizando Lineas...')
    df = df.copy()

    col_nro = 'nro_factura' if 'nro_factura' in df.columns else 'Nro Factura'
    col_lin = 'nro_linea'   if 'nro_linea'   in df.columns else 'Nro. Linea'

    # Ordenar y renumerar líneas secuencialmente por factura
    if col_nro in df.columns and col_lin in df.columns:
        df = df.sort_values([col_nro, col_lin]).reset_index(drop=True)
        df[col_lin] = df.groupby(col_nro).cumcount() + 1

    logger.info(f'Lineas normalizadas: {len(df)} filas')
    return df


# =============================================================================
# MYSQL - CONEXION Y ESTRUCTURA
# Funciones para establecer la conexión y garantizar que las tablas necesarias
# existen en la base de datos, incluyendo migraciones automáticas de columnas.
# =============================================================================

def conectar_mysql():
    """
    Establece y retorna una conexión activa al servidor MySQL usando los
    parámetros del bloque 'mysql' del archivo config.yaml.
    En caso de fallo loguea el error y relanza la excepción para que el
    flujo principal pueda manejarlo correctamente.
    """
    try:
        conn = mysql.connector.connect(**MYSQL)
        logger.info('Conexion MySQL establecida')
        return conn
    except Exception as e:
        logger.error(f'Error conectando a MySQL: {e}')
        raise


def crear_tablas(conn):
    """
    Verifica y crea las tablas relacionales del ETL si no existen:

      Cabecera : almacena un registro por documento (factura/rendición/solicitud).
                 Clave única: nro_factura.
      Lineas   : almacena el detalle de cada documento.
                 Clave única compuesta: (nro_factura, nro_linea).
      etl_control : tabla de auditoría con el resultado de cada ciclo de ejecución.

    Además ejecuta _migrar_columnas() para agregar dinámicamente columnas nuevas
    a tablas existentes sin necesidad de recrearlas (evita pérdida de datos).
    Al finalizar hace COMMIT para que la estructura quede persistida.
    """
    cursor = conn.cursor()

    # Tabla de cabeceras: un registro por documento con todos sus metadatos
    cursor.execute(
        'CREATE TABLE IF NOT EXISTS Cabecera ('
        'id                   INT AUTO_INCREMENT PRIMARY KEY,'
        'nro_factura          VARCHAR(50)    UNIQUE,'
        'tipo_documento       VARCHAR(50),'
        'desc_tipo_documento  VARCHAR(200),'
        'fecha_factura        DATE,'
        'fecha_contable       DATE,'
        'nro_proveedor        VARCHAR(30),'
        'nombre_proveedor     VARCHAR(200),'
        'sucursal             VARCHAR(50),'
        'importe_factura      DECIMAL(18,2),'
        'div_factura          VARCHAR(10),'
        'codigo_impuesto      VARCHAR(20),'
        'monto_impuesto       DECIMAL(18,2),'
        'descripcion          TEXT,'
        'nro_anticipo         VARCHAR(50),'
        'monto_anticipo       DECIMAL(18,2),'
        'nro_oc               VARCHAR(50),'
        'attribute_category   VARCHAR(100),'
        'attribute1           VARCHAR(150),'
        'attribute2           VARCHAR(150),'
        'attribute3           VARCHAR(150),'
        'attribute4           VARCHAR(150),'
        'attribute5           VARCHAR(150),'
        'attribute15          VARCHAR(150),'
        'origen               VARCHAR(50),'
        'unidad_operativa     VARCHAR(50),'
        'seg1_compania        VARCHAR(10),'
        'seg2_cuenta          VARCHAR(20),'
        'seg3_ceco            VARCHAR(10),'
        'seg4_programas       VARCHAR(20),'
        'seg5_proyectos       VARCHAR(20),'
        'seg6_temporadas      VARCHAR(20),'
        'seg7_futuro1         VARCHAR(20),'
        'seg8_futuro2         VARCHAR(20),'
        'seg9_futuro3         VARCHAR(20),'
        'seg10_analitico      VARCHAR(20),'
        'fecha_carga_etl      DATETIME DEFAULT CURRENT_TIMESTAMP,'
        'estado_flexfield     VARCHAR(20) DEFAULT \'PENDIENTE\','
        'advertencia_flexfield TEXT'
        ')'
    )

    # Tabla de líneas: detalle de ítems por documento con sus segmentos contables
    cursor.execute(
        'CREATE TABLE IF NOT EXISTS Lineas ('
        'id                   INT AUTO_INCREMENT PRIMARY KEY,'
        'nro_factura          VARCHAR(50),'
        'nro_proveedor        VARCHAR(30),'
        'nro_linea            INT,'
        'tipo_linea           VARCHAR(20),'
        'monto_linea          DECIMAL(18,2),'
        'div_factura          VARCHAR(10),'
        'fecha_contable       VARCHAR(30),'
        'descripcion          TEXT,'
        'cantidad_facturada   DECIMAL(18,4),'
        'precio_unitario      DECIMAL(18,2),'
        'codigo_impuesto      VARCHAR(20),'
        'attribute_category_lin VARCHAR(100),'
        'attribute1_lin         VARCHAR(150),'
        'seg1_compania        VARCHAR(10),'
        'seg2_cuenta          VARCHAR(20),'
        'seg3_ceco            VARCHAR(10),'
        'seg4_programas       VARCHAR(20),'
        'seg5_proyectos       VARCHAR(20),'
        'seg6_temporadas      VARCHAR(20),'
        'seg7_futuro1         VARCHAR(20),'
        'seg8_futuro2         VARCHAR(20),'
        'seg9_futuro3         VARCHAR(20),'
        'seg10_analitico      VARCHAR(20),'
        'fecha_carga_etl      DATETIME DEFAULT CURRENT_TIMESTAMP,'
        'estado_flexfield     VARCHAR(20) DEFAULT \'PENDIENTE\','
        'advertencia_flexfield TEXT,'
        'UNIQUE KEY uq_linea (nro_factura, nro_linea)'
        ')'
    )

    # Migración automática de columnas nuevas en Cabecera sin recrear la tabla
    _migrar_columnas(cursor, 'Cabecera', [
        ('nro_oc',             'VARCHAR(50)'),
        ('attribute_category', 'VARCHAR(100)'),
        ('attribute1',         'VARCHAR(150)'),
        ('attribute2',         'VARCHAR(150)'),
        ('attribute3',         'VARCHAR(150)'),
        ('attribute4',         'VARCHAR(150)'),
        ('attribute5',         'VARCHAR(150)'),
        ('attribute15',        'VARCHAR(150)'),
        ('seg4_programas',     'VARCHAR(20)'),
        ('seg5_proyectos',     'VARCHAR(20)'),
        ('seg6_temporadas',    'VARCHAR(20)'),
        ('seg7_futuro1',       'VARCHAR(20)'),
        ('seg8_futuro2',       'VARCHAR(20)'),
        ('seg9_futuro3',       'VARCHAR(20)'),
        ('seg10_analitico',    'VARCHAR(20)'),
    ])

    # Migración automática de columnas nuevas en Lineas sin recrear la tabla
    _migrar_columnas(cursor, 'Lineas', [
        ('attribute_category_lin', 'VARCHAR(100)'),
        ('attribute1_lin',         'VARCHAR(150)'),
        ('seg4_programas',  'VARCHAR(20)'),
        ('seg5_proyectos',  'VARCHAR(20)'),
        ('seg6_temporadas', 'VARCHAR(20)'),
        ('seg7_futuro1',    'VARCHAR(20)'),
        ('seg8_futuro2',    'VARCHAR(20)'),
        ('seg9_futuro3',    'VARCHAR(20)'),
        ('seg10_analitico', 'VARCHAR(20)'),
    ])

    # Tabla de control de auditoría: registra resultado de cada ciclo ETL
    cursor.execute(
        'CREATE TABLE IF NOT EXISTS etl_control ('
        'id                  INT AUTO_INCREMENT PRIMARY KEY,'
        'fecha_ejecucion     DATETIME DEFAULT CURRENT_TIMESTAMP,'
        'registros_cabecera  INT,'
        'registros_lineas    INT,'
        'estado              VARCHAR(20),'
        'detalle             TEXT'
        ')'
    )

    conn.commit()
    logger.info('Tablas verificadas/creadas correctamente.')


def _migrar_columnas(cursor, tabla, columnas):
    """
    Intenta agregar cada columna de la lista a la tabla indicada mediante ALTER TABLE.
    Si la columna ya existe MySQL lanza una excepción que se captura y silencia,
    permitiendo que el resto de columnas se procesen normalmente.
    Este mecanismo evita tener que verificar el esquema antes de cada migración.
    """
    for col_name, col_def in columnas:
        try:
            cursor.execute(f'ALTER TABLE {tabla} ADD COLUMN {col_name} {col_def}')
            logger.info(f'Migracion: columna {col_name} agregada a {tabla}.')
        except Exception:
            pass


# =============================================================================
# INSERCION MYSQL
# Funciones para persistir los datos validados en las tablas relacionales.
# =============================================================================

def insertar_cabecera(df, conn):
    """
    Inserta registros de cabecera en MySQL fila por fila con verificación previa
    de duplicados para garantizar idempotencia:
      - Consulta SELECT previo por nro_factura: si ya existe lo omite (omit++).
      - Si no existe ejecuta INSERT con todos los campos mapeados y limpios.
      - limpiar() aplica automáticamente el truncado a 200 chars en descripciones.
      - Los segmentos contables (seg1..seg10) usan _seg_o_cero() para garantizar
        que nunca queden vacíos en campos que el ERP requiere valor neutro '0'.
      - El campo seg6_temporadas usa el año actual como fallback si viene vacío.
      - Al finalizar hace COMMIT y retorna el conteo de registros nuevos insertados.
    """
    cursor = conn.cursor(buffered=True)
    ins  = 0
    omit = 0

    for _, r in df.iterrows():
        # Verificar si la factura ya existe para evitar duplicados
        nro = limpiar(r.get('nro_factura') or r.get('Nro Factura'))
        cursor.execute('SELECT id FROM Cabecera WHERE nro_factura = %s', (nro,))
        if cursor.fetchone():
            omit += 1
            continue

        try:
            cursor.execute(
                "INSERT INTO Cabecera ("
                "  nro_factura, tipo_documento, desc_tipo_documento,"
                "  fecha_factura, fecha_contable, nro_proveedor, nombre_proveedor,"
                "  importe_factura, div_factura, descripcion,"
                "  nro_oc,"
                "  attribute_category, attribute1, attribute2, attribute3,"
                "  attribute4, attribute5, attribute15,"
                "  seg1_compania, seg2_cuenta, seg3_ceco,"
                "  seg4_programas, seg5_proyectos, seg6_temporadas,"
                "  seg7_futuro1, seg8_futuro2, seg9_futuro3, seg10_analitico,"
                "  estado_flexfield, advertencia_flexfield"
                ") VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (
                    nro,
                    #limpieza de campos de texto y truncado a 200 chars en descripciones
                    limpiar(r.get('tipo_documento')       or r.get('Tipo Documento')),
                    #limpieza de campos de texto y truncado a 200 chars en descripciones
                    limpiar(r.get('desc_tipo_documento')),
                    #limpieza de campos de fecha: si vienen vacíos se reemplazan por None para que MySQL los guarde como NULL
                    limpiar(r.get('fecha_factura')        or r.get('Fecha Factura')),
                    limpiar(r.get('fecha_contable')       or r.get('Fecha Contable')),
                    #limpieza de campos de texto y truncado a 200 chars en descripciones
                    limpiar(r.get('nro_proveedor')        or r.get('Nro Proveedor')),
                    limpiar(r.get('nombre_proveedor')     or r.get('Nombre Proveedor')),
                    #limpieza de campos numéricos: si vienen vacíos se reemplazan por 0 para cumplir con el ERP
                    limpiar(r.get('importe_factura')      or r.get('Importe Factura'), 'num'),
                    #Limpieza de campos de texto y truncado a 200 chars en descripciones
                    limpiar(r.get('div_factura')          or r.get('Div Factura')),
                    # limpiar() aplica [:200] automáticamente en campos de texto
                    limpiar(r.get('descripcion')          or r.get('Descripción') or r.get('Descripcion')),
                    #Limpieza de campos de texto y truncado a 200 chars en descripciones
                    limpiar(r.get('nro_oc')               or r.get('Número OC') or r.get('Numero OC')),
                    limpiar(r.get('attribute_category')   or r.get('26 - ATTRIBUTE_CATEGORY')),
                    limpiar(r.get('attribute1')           or r.get('27 - ATTRIBUTE1')),
                    limpiar(r.get('attribute2')           or r.get('28 - ATTRIBUTE2')),
                    limpiar(r.get('attribute3')           or r.get('29 - ATTRIBUTE3')),
                    limpiar(r.get('attribute4')           or r.get('30 - ATTRIBUTE4')),
                    limpiar(r.get('attribute5')           or r.get('31 - ATTRIBUTE5')),
                    limpiar(r.get('attribute15')          or r.get('41 - ATTRIBUTE15')),
                    # Limpieza de segmentos contables: si vienen vacíos se reemplazan por '0' para cumplir con el ERP
                    _seg_o_cero(r.get('seg1_compania')    or r.get('Seg1 Compania')),
                    _seg_o_cero(r.get('seg2_cuenta')      or r.get('Seg2 Cuenta')),
                    '00',
                    _seg_o_cero(r.get('seg4_programas')   or r.get('Seg4 Programas')),
                    _seg_o_cero(r.get('seg5_proyectos')   or r.get('Seg5 Proyectos')),
                    r.get('seg6_temporadas') or _ANO_ACTUAL,
                    r.get('seg7_futuro1')    or '0000',
                    r.get('seg8_futuro2')    or '0000',
                    r.get('seg9_futuro3')    or '0000',
                    r.get('seg10_analitico') or '0000',
                    limpiar(r.get('estado_flexfield')) or 'PENDIENTE',
                    limpiar(r.get('advertencia_flexfield')),
                )
            )
            ins += 1
        except Exception as e:
            logger.error(f"Error insertando cabecera {nro}: {e}")

    conn.commit()
    logger.info(f"Cabecera: {ins} insertadas, {omit} omitidas (ya existian).")
    return ins


def insertar_lineas(df, conn):
    """
    Inserta líneas de detalle en MySQL mediante volcado masivo por lotes (executemany)
    con la cláusula ON DUPLICATE KEY UPDATE para manejar colisiones en la clave única
    (nro_factura, nro_linea) actualizando monto, descripción y estado flexfield.

    Proceso por cada fila del DataFrame:
      1. Extrae y limpia nro_factura y nro_linea (con conversión a int).
      2. Mapea todos los campos al orden exacto del INSERT parametrizado.
      3. limpiar() garantiza truncado a 200 chars en el campo descripcion.
      4. Acumula tuplas en lista 'data' para el batch insert.

    Si la lista queda vacía (todas las filas fallaron validación) retorna 0.
    Al finalizar hace COMMIT y retorna rowcount del executemany.
    """
    cursor = conn.cursor()
    data   = []

    for _, r in df.iterrows():
        nro = limpiar(r.get('nro_factura') or r.get('Nro Factura'))
        try:
            lin = int(float(limpiar(r.get('nro_linea') or r.get('Nro. Linea'), 'num')))
        except (TypeError, ValueError):
            logger.warning(f"Nro linea invalido para factura {nro}, fila omitida.")
            continue

        data.append((
            nro,
            limpiar(r.get('nro_proveedor')      or r.get('Nro Proveedor')),
            lin,
            limpiar(r.get('tipo_linea')         or r.get('Tipo Linea')),
            limpiar(r.get('monto_linea')        or r.get('Monto Linea'),        'num'),
            limpiar(r.get('div_factura')        or r.get('Div Factura')),
            limpiar(r.get('fecha_contable')     or r.get('Fecha Contable')),
            # limpiar() aplica [:200] automáticamente — máximo soportado por el ERP
            limpiar(r.get('descripcion')        or r.get('Descripcion') or r.get('Descripción')),
            limpiar(r.get('cantidad_facturada') or r.get('Cantiadad Facturada') or r.get('Cantidad Facturada'), 'num'),
            limpiar(r.get('precio_unitario')    or r.get('Precio Unitario'),    'num'),
            limpiar(r.get('attribute_category_lin') or r.get('38 - ATTRIBUTE_CATEGORY')),
            limpiar(r.get('attribute1_lin')         or r.get('39 - ATTRIBUTE1')),
            _seg_o_cero(r.get('seg1_compania')  or r.get('Seg1 Compania')),
            _seg_o_cero(r.get('seg2_cuenta')    or r.get('Seg2 Cuenta')),
            _seg_o_cero(r.get('seg3_ceco')      or r.get('Seg3 CeCo')),
            _seg_o_cero(r.get('seg4_programas') or r.get('Seg4 Programas')),
            _seg_o_cero(r.get('seg5_proyectos') or r.get('Seg5 Proyectos')),
            r.get('seg6_temporadas') or '0000',
            r.get('seg7_futuro1')    or '0000',
            r.get('seg8_futuro2')    or '0000',
            r.get('seg9_futuro3')    or '0000',
            r.get('seg10_analitico') or '0000',
            limpiar(r.get('estado_flexfield')) or 'PENDIENTE',
            limpiar(r.get('advertencia_flexfield')),
        ))

    if not data:
        logger.warning("insertar_lineas: sin datos validos para insertar.")
        return 0

    try:
        cursor.executemany(
            """
            INSERT INTO Lineas (
                nro_factura, nro_proveedor, nro_linea, tipo_linea, monto_linea,
                div_factura, fecha_contable, descripcion, cantidad_facturada,
                precio_unitario,
                attribute_category_lin, attribute1_lin,
                seg1_compania, seg2_cuenta, seg3_ceco,
                seg4_programas, seg5_proyectos, seg6_temporadas,
                seg7_futuro1, seg8_futuro2, seg9_futuro3, seg10_analitico,
                estado_flexfield, advertencia_flexfield
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON DUPLICATE KEY UPDATE
                monto_linea           = VALUES(monto_linea),
                descripcion           = VALUES(descripcion),
                estado_flexfield      = VALUES(estado_flexfield),
                advertencia_flexfield = VALUES(advertencia_flexfield)
            """,
            data
        )
        afectadas = cursor.rowcount
    except Exception as e:
        logger.error(f"Error masivo insertando lineas: {e}")
        afectadas = 0

    conn.commit()
    logger.info(f"Lineas insertadas/actualizadas: {afectadas} de {len(data)} preparadas.")
    return afectadas


# =============================================================================
# GENERACION CSV SALIDA
# Construye los dos archivos CSV finales con el esquema exacto que espera el ERP.
# =============================================================================

def generar_csv_salida(df_cab, df_lin):
    """
    Genera cabecera_erp.csv y lineas_erp.csv en data/salida/ con el esquema
    estricto de columnas y orden requerido por el ERP destino.

    Flujo interno:
      1. Completa columnas faltantes con valores por defecto del bloque 'negocio'
         del config.yaml (sucursal, código impuesto, términos pago, etc.).
      2. FIX v8.2: rellena seg6_temporadas solo si el valor es genuinamente nulo
         (None/nan/NaT/string vacío), respetando '0000' y valores reales del API.
      3. Formatea montos según divisa: CLP → entero, otras → 2 decimales con coma.
      4. Aplica _formatear() que:
           a. Renombra columnas internas al nombre exacto del ERP via mapeo.
           b. Crea columnas faltantes con '' (para cols vacías) o '0' (para el resto).
           c. Convierte todo a string y limpia saltos de línea residuales.
           d. Fuerza '' en columnas que el ERP espera vacías (_COLS_VACIAS_*).
      5. Escribe los CSV con separador ';' y codificación utf-8-sig.
      6. Retorna tupla (n_filas_cabecera, n_filas_lineas) para el control SFTP.

    FIX v8.3: la función limpiar() ya garantiza 200 chars máximo en texto,
    por lo que las descripciones llegan truncadas desde la etapa de inserción.
    El _formatear() final respeta esos valores sin volver a expandirlos.

    FIX v8.2: seg6_temporadas ya no se pisa con el año actual.
    Solo se rellena si el valor es genuinamente nulo.
    '0000' (sin temporada declarada) se respeta tal cual llega desde rinde_gastos.
    """
    if len(df_cab) == 0 and len(df_lin) == 0:
        logger.info("Sin datos para generar CSV de salida.")
        return 0, 0

    # Orden exacto de columnas requerido por el ERP para el archivo de cabecera
    cols_cab = [
        "Nro Factura",
        "Tipo Documento",
        "Fecha Factura",
        "Fecha Contable",
        "Número OC",
        "Nro Proveedor",
        "Nombre Proveedor",
        "Sucursal",
        "Importe Factura",
        "Div Factura",
        "Codigo Impuesto",
        "Monto Impuesto",
        "Términos Pago",
        "Fecha Vencimiento",
        "Descripción",
        "Sub.Tipo Documento",
        "Nro Anticipo",
        "Monto Aplicado Anticipo",
        "Grupo Pago",
        "Fecha Recepcion Factura",
        "26 - ATTRIBUTE_CATEGORY",
        "27 - ATTRIBUTE1",
        "28 - ATTRIBUTE2",
        "29 - ATTRIBUTE3",
        "30 - ATTRIBUTE4",
        "31 - ATTRIBUTE5",
        "41 - ATTRIBUTE15",
        "Origen",
        "Unidad Operativa",
        "Cuenta Pasivo - Segment1 Compañía",
        "Cuenta Pasivo - Segment2 Cuenta",
        "Cuenta Pasivo - Segment3 Centro de Costo",
        "Cuenta Pasivo - Segment4 Programas",
        "Cuenta Pasivo - Segment5 Proyectos",
        "Cuenta Pasivo - Segment6 Temporadas",
        "Cuenta Pasivo - Segment7 Futuro1",
        "Cuenta Pasivo - Segment8 Futuro2",
        "Cuenta Pasivo - Segment9 Futuro2",
        "Cuenta Pasivo - Segmento10 Analitico",
    ]

    # Orden exacto de columnas requerido por el ERP para el archivo de líneas
    cols_lin = [
        "Nro Factura",
        "Nro Proveedor",
        "Nro. Linea",
        "Tipo Linea",
        "Monto Linea",
        "Fecha Contable",
        "Descripcion",
        "Flag Monto Incluye Impuesto",
        "Número OC",
        "Cantiadad Facturada",
        "Precio Unitario",
        "Codigo Impuesto",
        "Grupo Retencion",
        "38 - ATTRIBUTE_CATEGORY",
        "39 - ATTRIBUTE1",
        "Numero Recepcion",
        "Cuenta Distribucion -Segment1 Compañía",
        "Cuenta Distribucion - Segment2 Cuenta",
        "Cuenta Distribucion - Segment3 Centro de Costo",
        "Cuenta Distribucion - Segment4 Programas",
        "Cuenta Distribucion - Segment5 Proyectos",
        "Cuenta Distribucion - Segment6 Temporadas",
        "Cuenta Distribucion - Segment7 Futuro1",
        "Cuenta Distribucion - Segment8 Futuro2",
        "Cuenta Distribucion - Segment9 Futuro2",
        "Cuenta Distribucion - Segmento10 Analitico",
    ]

    # Mapeo de nombres internos (snake_case) a nombres de columna del ERP (cabecera)
    map_cab = {
        'nro_factura'        : 'Nro Factura',
        'tipo_documento'     : 'Tipo Documento',
        'fecha_factura'      : 'Fecha Factura',
        'Fecha Factura'      : 'Fecha Factura',
        'fecha_contable'     : 'Fecha Contable',
        'Fecha Contable'     : 'Fecha Contable',
        'nro_oc'             : 'Número OC',
        'nro_proveedor'      : 'Nro Proveedor',
        'nombre_proveedor'   : 'Nombre Proveedor',
        'sucursal'           : 'Sucursal',
        'importe_factura'    : 'Importe Factura',
        'div_factura'        : 'Div Factura',
        'codigo_impuesto'    : 'Codigo Impuesto',
        'monto_impuesto'     : 'Monto Impuesto',
        'terminos_pago'      : 'Términos Pago',
        'descripcion'        : 'Descripción',
        'Descripcion'        : 'Descripción',
        'nro_anticipo'       : 'Nro Anticipo',
        'monto_anticipo'     : 'Monto Aplicado Anticipo',
        'grupo_pago'         : 'Grupo Pago',
        'attribute_category' : '26 - ATTRIBUTE_CATEGORY',
        'attribute1'         : '27 - ATTRIBUTE1',
        'attribute2'         : '28 - ATTRIBUTE2',
        'attribute3'         : '29 - ATTRIBUTE3',
        'attribute4'         : '30 - ATTRIBUTE4',
        'attribute5'         : '31 - ATTRIBUTE5',
        'attribute15'        : '41 - ATTRIBUTE15',
        'origen'             : 'Origen',
        'unidad_operativa'   : 'Unidad Operativa',
        'seg1_compania'      : 'Cuenta Pasivo - Segment1 Compañía',
        'seg2_cuenta'        : 'Cuenta Pasivo - Segment2 Cuenta',
        'seg3_ceco'          : 'Cuenta Pasivo - Segment3 Centro de Costo',
        'seg4_programas'     : 'Cuenta Pasivo - Segment4 Programas',
        'seg5_proyectos'     : 'Cuenta Pasivo - Segment5 Proyectos',
        'seg6_temporadas'    : 'Cuenta Pasivo - Segment6 Temporadas',
        'seg7_futuro1'       : 'Cuenta Pasivo - Segment7 Futuro1',
        'seg8_futuro2'       : 'Cuenta Pasivo - Segment8 Futuro2',
        'seg9_futuro3'       : 'Cuenta Pasivo - Segment9 Futuro2',
        'seg10_analitico'    : 'Cuenta Pasivo - Segmento10 Analitico',
    }

    # Mapeo de nombres internos (snake_case) a nombres de columna del ERP (líneas)
    map_lin = {
        'nro_factura'            : 'Nro Factura',
        'nro_proveedor'          : 'Nro Proveedor',
        'nro_linea'              : 'Nro. Linea',
        'tipo_linea'             : 'Tipo Linea',
        'monto_linea'            : 'Monto Linea',
        'fecha_contable'         : 'Fecha Contable',
        'Fecha Contable'         : 'Fecha Contable',
        'descripcion'            : 'Descripcion',
        'flag_impuesto'          : 'Flag Monto Incluye Impuesto',
        'cantidad_facturada'     : 'Cantiadad Facturada',
        'precio_unitario'        : 'Precio Unitario',
        'codigo_impuesto'        : 'Codigo Impuesto',
        'attribute_category_lin' : '38 - ATTRIBUTE_CATEGORY',
        'attribute1_lin'         : '39 - ATTRIBUTE1',
        'seg1_compania'          : 'Cuenta Distribucion -Segment1 Compañía',
        'seg2_cuenta'            : 'Cuenta Distribucion - Segment2 Cuenta',
        'seg3_ceco'              : 'Cuenta Distribucion - Segment3 Centro de Costo',
        'seg4_programas'         : 'Cuenta Distribucion - Segment4 Programas',
        'seg5_proyectos'         : 'Cuenta Distribucion - Segment5 Proyectos',
        'seg6_temporadas'        : 'Cuenta Distribucion - Segment6 Temporadas',
        'seg7_futuro1'           : 'Cuenta Distribucion - Segment7 Futuro1',
        'seg8_futuro2'           : 'Cuenta Distribucion - Segment8 Futuro2',
        'seg9_futuro3'           : 'Cuenta Distribucion - Segment9 Futuro2',
        'seg10_analitico'        : 'Cuenta Distribucion - Segmento10 Analitico',
    }

    # Nodo de configuración del negocio para valores por defecto
    negocio = CONFIG.get('negocio', {})

    # ── Completar columnas faltantes en cabecera con valores por defecto ────
    df_cab = df_cab.copy()
    for col, default in [
        ('sucursal',        negocio.get('sucursal', 'OFICINA')),
        ('codigo_impuesto', negocio.get('codigo_impuesto', 'EXENTO')),
        ('monto_impuesto',  '0'),
        ('terminos_pago',   negocio.get('terminos_pago', 'AL CONTADO CONTRA ENTREGA')),
        ('grupo_pago',      negocio.get('grupo_pago', 'FONDOS POR RENDIR')),
        ('origen',          negocio.get('origen', 'RINDEGASTOS')),
        ('unidad_operativa',negocio.get('unidad_operativa', 'TVN UO')),
    ]:
        if col not in df_cab.columns:
            df_cab[col] = default

    # Forzar seg3_ceco a '00' en cabecera (cuenta pasivo no lleva centro de costo)
    df_cab['seg3_ceco'] = '00'

    # FIX v8.2: rellenar seg6_temporadas solo si el valor es genuinamente nulo
    # No tocar '0000' (sin temporada) ni ningún valor real ya asignado
    if 'seg6_temporadas' in df_cab.columns:
        df_cab['seg6_temporadas'] = df_cab['seg6_temporadas'].replace(
            {'': _ANO_ACTUAL, 'nan': _ANO_ACTUAL, 'None': _ANO_ACTUAL, 'NaT': _ANO_ACTUAL}
        ).fillna(_ANO_ACTUAL)
    else:
        df_cab['seg6_temporadas'] = _ANO_ACTUAL

    # Rellenar segmentos futuros con '0000' solo si están vacíos o son nulos
    for col in ['seg7_futuro1', 'seg8_futuro2', 'seg9_futuro3', 'seg10_analitico']:
        if col in df_cab.columns:
            df_cab[col] = df_cab[col].replace(
                {'': '0000', 'nan': '0000', 'None': '0000'}
            ).fillna('0000')
        else:
            df_cab[col] = '0000'

    # ── Completar columnas faltantes en líneas con valores por defecto ──────
    df_lin = df_lin.copy()
    if 'flag_impuesto' not in df_lin.columns:
        df_lin['flag_impuesto'] = negocio.get('flag_impuesto', 'N')
    if 'codigo_impuesto' not in df_lin.columns:
        df_lin['codigo_impuesto'] = negocio.get('codigo_impuesto', 'EXENTO')

    # FIX v8.2: mismo tratamiento seguro para seg6 en líneas
    if 'seg6_temporadas' in df_lin.columns:
        df_lin['seg6_temporadas'] = df_lin['seg6_temporadas'].replace(
            {'': '0000', 'nan': '0000', 'None': '0000', 'NaT': '0000'}
        ).fillna('0000')
    else:
        df_lin['seg6_temporadas'] = '0000'

    # Rellenar segmentos futuros de líneas con '0000' si están vacíos
    for col in ['seg7_futuro1', 'seg8_futuro2', 'seg9_futuro3', 'seg10_analitico']:
        if col in df_lin.columns:
            df_lin[col] = df_lin[col].replace(
                {'': '0000', 'nan': '0000', 'None': '0000'}
            ).fillna('0000')
        else:
            df_lin[col] = '0000'

    # ── Formatear montos según divisa ────────────────────────────────────────

    def _aplicar_formato_montos_cab(df):
        """
        Formatea los campos de monto de cabecera (importe, impuesto, anticipo)
        según la divisa del documento: CLP sin decimales, otras con 2 decimales.
        """
        df = df.copy()
        div_col = 'div_factura' if 'div_factura' in df.columns else None
        for col_monto in ['importe_factura', 'monto_impuesto', 'monto_anticipo']:
            if col_monto not in df.columns:
                continue
            if div_col:
                df[col_monto] = [
                    _fmt_monto_erp(v, d)
                    for v, d in zip(df[col_monto], df[div_col])
                ]
            else:
                df[col_monto] = df[col_monto].apply(lambda v: _fmt_monto_erp(v, 'CLP'))
        return df

    def _aplicar_formato_montos_lin(df):
        """
        Formatea los campos de monto de líneas (monto_linea, precio_unitario)
        según la divisa del documento: CLP sin decimales, otras con 2 decimales.
        """
        df = df.copy()
        if 'div_factura' in df.columns:
            div_series = df['div_factura']
        else:
            div_series = pd.Series(['CLP'] * len(df), index=df.index)

        for col_monto in ['monto_linea', 'precio_unitario']:
            if col_monto not in df.columns:
                continue
            df[col_monto] = [
                _fmt_monto_erp(v, d)
                for v, d in zip(df[col_monto], div_series)
            ]
        return df

    df_cab = _aplicar_formato_montos_cab(df_cab)
    df_lin = _aplicar_formato_montos_lin(df_lin)

    # Columna de fecha contable en líneas debe enviarse vacía al ERP
    _COLS_FORZAR_VACIO_LIN = {'Fecha Contable'}

    def _formatear(df, columnas, mapeo, cols_vacias, cols_forzar_vacio=None):
        """
        Reestructura un DataFrame al esquema exacto del ERP:
          1. Renombra columnas internas según el mapeo provisto.
          2. Crea columnas faltantes: '' para cols_vacias y cols_forzar_vacio, '0' para el resto.
          3. Selecciona y ordena solo las columnas del esquema ERP.
          4. Convierte todo a string y limpia saltos de línea residuales.
          5. Aplica valores finales por tipo de columna:
               - cols_forzar_vacio → siempre '' (independiente del valor)
               - cols_vacias       → '' cuando contiene 'None', 'nan', 'NaT'
               - resto             → '0' cuando contiene '' o representaciones nulas
        """
        cols_forzar_vacio = cols_forzar_vacio or set()
        df_out = df.rename(columns=mapeo).copy()

        # Crear columnas ausentes con valor neutro según tipo
        for col in columnas:
            if col not in df_out.columns:
                df_out[col] = '' if col in (cols_vacias | cols_forzar_vacio) else '0'

        # Seleccionar columnas en el orden exacto del ERP y convertir a string
        df_out = df_out[columnas].astype(str)
        # Eliminar saltos de línea que podrían romper el CSV
        df_out = df_out.apply(lambda x: x.str.replace(r'[\r\n]', ' ', regex=True))

        # Aplicar reglas de valor final por tipo de columna
        for col in df_out.columns:
            if col in cols_forzar_vacio:
                df_out[col] = ''
            elif col in cols_vacias:
                df_out[col] = df_out[col].replace({'None': '', 'nan': '', 'NaT': ''})
            else:
                df_out[col] = df_out[col].replace({'': '0', 'None': '0', 'nan': '0', 'NaT': '0'})

        return df_out

    # Generar DataFrames finales con el esquema exacto del ERP
    final_cab = _formatear(df_cab, cols_cab, map_cab, _COLS_VACIAS_CAB)
    final_lin = _formatear(df_lin, cols_lin, map_lin, _COLS_VACIAS_LIN,
                           cols_forzar_vacio=_COLS_FORZAR_VACIO_LIN)

    # Escribir archivos CSV en la carpeta de salida
    os.makedirs('data/salida', exist_ok=True)
    final_cab.to_csv(RUTA_CABECERA_SALIDA, sep=';', index=False, encoding='utf-8-sig')
    final_lin.to_csv(RUTA_LINEAS_SALIDA,   sep=';', index=False, encoding='utf-8-sig')

    n_cab_csv = len(final_cab)
    n_lin_csv = len(final_lin)
    logger.info(f"CSV salida generados: Cabecera ({n_cab_csv} filas), Lineas ({n_lin_csv} filas).")
    return n_cab_csv, n_lin_csv


# =============================================================================
# SFTP
# Funciones para transferir los CSV generados al servidor remoto del ERP.
# =============================================================================

def subir_csv_sftp(n_cab, n_lin):
    """
    Transfiere los archivos CSV de cabecera y líneas al servidor SFTP del ERP.

    Flujo:
      1. Si ambos CSV tienen 0 filas, omite la transferencia (nada que subir).
      2. Establece sesión SSH con AutoAddPolicy (acepta host key desconocida).
      3. Limpia archivos .csv residuales en la carpeta remota 'in/' del ERP.
      4. Sube cabecera_erp.csv y lineas_erp.csv con prefijo de fecha AAAAMMDD.
      5. Cierra sesión SFTP y SSH en el bloque finally para garantizar liberación
         de recursos incluso si ocurre una excepción durante la transferencia.

    Los parámetros de conexión (host, port, user, password, ruta_salida) provienen
    del bloque 'sftp' del archivo config.yaml.
    """
    if n_cab == 0 and n_lin == 0:
        logger.info("SFTP: archivos CSV sin filas, no se sube nada.")
        return

    cliente = None
    sftp    = None
    try:
        # Abrir sesión SSH aceptando cualquier host key (entorno controlado interno)
        cliente = paramiko.SSHClient()
        cliente.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        cliente.connect(
            hostname=SFTP['host'], port=SFTP['port'],
            username=SFTP['user'], password=SFTP['password'], timeout=30,
        )
        sftp    = cliente.open_sftp()
        ruta_in = f"{SFTP['ruta_salida'].rstrip('/')}/in/"

        # Limpiar CSVs anteriores en la carpeta remota para evitar duplicados en el ERP
        try:
            eliminados = 0
            for archivo in sftp.listdir(ruta_in):
                if archivo.lower().endswith('.csv'):
                    sftp.remove(f"{ruta_in}{archivo}")
                    eliminados += 1
            if eliminados:
                logger.info(f"SFTP: {eliminados} archivos .csv anteriores eliminados")
        except Exception as e:
            logger.warning(f"SFTP: no se pudo limpiar anteriores: {e}")

        # Subir archivos con prefijo de fecha para identificar el lote de carga
        prefijo = datetime.now().strftime('%Y%m%d')
        sftp.put(RUTA_CABECERA_SALIDA, f"{ruta_in}{prefijo}_Cabecera.csv")
        sftp.put(RUTA_LINEAS_SALIDA,   f"{ruta_in}{prefijo}_Lineas.csv")
        logger.info(
            f"SFTP: subidos -> {prefijo}_Cabecera.csv ({n_cab} filas), "
            f"{prefijo}_Lineas.csv ({n_lin} filas)"
        )
    except Exception as e:
        logger.error(f"Error SFTP: {e}")
    finally:
        # Garantizar cierre de sesiones independientemente del resultado
        if sftp:    sftp.close()
        if cliente: cliente.close()


def registrar_control(conn, cab_ins, lin_ins, estado, detalle=''):
    """
    Inserta un registro de auditoría en la tabla etl_control con el resultado
    del ciclo actual: cantidad de registros procesados, estado ('ok'/'error')
    y detalle textual con el resumen del validador flexfield.
    Captura y loguea cualquier excepción sin interrumpir el flujo principal.
    """
    try:
        cursor = conn.cursor()
        cursor.execute(
            'INSERT INTO etl_control (registros_cabecera, registros_lineas, estado, detalle) '
            'VALUES (%s, %s, %s, %s)',
            (cab_ins, lin_ins, estado, detalle)
        )
        conn.commit()
    except Exception as e:
        logger.error(f"No se pudo registrar en etl_control: {e}")


# =============================================================================
# MAIN
# Función principal que orquesta secuencialmente los 9 pasos del flujo ETL:
#   1. Extracción desde APIs v1 y v2 de RindeGastos (con fallback a CSV local)
#   2. Normalización de cabecera y líneas
#   3. Conexión a MySQL
#   4. Validación de FlexFields contables
#   5. Verificación de estructura de tablas
#   6. Inserción en MySQL (idempotente por nro_factura/nro_linea)
#   7. (implícito en paso 6) Registro de control de auditoría
#   8. Generación de CSV de salida y transferencia SFTP al ERP
#   9. Post-procesamiento de archivos .out devueltos por el ERP
#
# Los errores no críticos (ej: fallo en .out) se loguean sin detener el ciclo.
# Los errores críticos se capturan en el bloque except externo y se loguean
# con exc_info=True para incluir el traceback completo.
# La conexión MySQL se cierra siempre en el bloque finally interno.
# =============================================================================

def main():
    logger.info('=' * 60)
    logger.info('ETL AUX ERP - Iniciando ciclo')
    logger.info('=' * 60)

    # Garantizar existencia de directorios necesarios antes de iniciar
    for directorio in ('logs', 'data/salida', 'data/out', 'data/entrada'):
        os.makedirs(directorio, exist_ok=True)

    try:
        # ── PASO 1: Extracción desde APIs v1 y v2 de RindeGastos ────────────
        logger.info('--- PASO 1: Obteniendo datos desde API v1 y v2 ---')
        df_cab, df_lin = generar_csvs_desde_api()

        # Fallback: si la API no devuelve datos, intentar leer CSV locales previos
        if len(df_cab) == 0:
            logger.info('API sin datos. Intentando leer CSV locales...')
            try:
                df_cab = leer_csv(RUTA_CABECERA_API, 'Cabecera')
                df_lin = leer_csv(RUTA_LINEAS_API,   'Lineas')
            except FileNotFoundError:
                logger.info('Sin datos en APIs ni CSV locales. Fin del ciclo.')
                return
            except Exception as e:
                logger.info(f'CSV local vacio o invalido ({e}). Fin del ciclo.')
                return
            if len(df_cab) == 0:
                logger.info('CSV local existe pero esta vacio. Fin del ciclo.')
                return

        # ── PASO 2: Normalización de estructuras de datos ────────────────────
        logger.info('--- PASO 2: Normalizando datos ---')
        df_cab = normalizar_cabecera(df_cab)
        df_lin = normalizar_lineas(df_lin)

        # ── PASO 3: Conexión a MySQL ─────────────────────────────────────────
        logger.info('--- PASO 3: Conectando a MySQL ---')
        conn = conectar_mysql()

        try:
            # ── PASO 4: Validación de FlexFields contables ───────────────────
            logger.info('--- PASO 4: Validando Flexfields ---')
            df_cab_val, df_lin_val, resumen_val = validador.validar_csv(df_cab, df_lin, conn)

            # ── PASO 5: Verificación y creación de tablas MySQL ──────────────
            logger.info('--- PASO 5: Verificando tablas ---')
            crear_tablas(conn)

            # ── PASO 6: Inserción en MySQL ────────────────────────────────────
            logger.info('--- PASO 6: Insertando en MySQL ---')
            cab_ins = insertar_cabecera(df_cab_val, conn)
            lin_ins = insertar_lineas(df_lin_val,   conn)

            # Construir resumen de auditoría con resultados del validador flexfield
            detalle = (
                f"APIs:v1+v2 | "
                f"Flexfield -> Cab[V:{resumen_val['cab_validas']} "
                f"A:{resumen_val['cab_advertencias']} E:{resumen_val['cab_errores']}] "
                f"Lin[V:{resumen_val['lin_validas']} "
                f"A:{resumen_val['lin_advertencias']} E:{resumen_val['lin_errores']}]"
            )
            registrar_control(conn, cab_ins, lin_ins, 'ok', detalle)

            # ── PASO 8: Generación de CSV de salida y transferencia SFTP ─────
            logger.info('--- PASO 8: Generando CSV y subiendo al SFTP ---')
            n_cab_csv, n_lin_csv = generar_csv_salida(df_cab_val, df_lin_val)
            subir_csv_sftp(n_cab_csv, n_lin_csv)

        finally:
            # Siempre cerrar la conexión MySQL al terminar el bloque try
            conn.close()
            logger.info('Conexion MySQL cerrada.')

        # ── PASO 9: Post-procesamiento de respuestas .out del ERP ────────────
        logger.info('--- PASO 9: Procesando respuestas .out del ERP ---')
        try:
            procesador_out_erp.procesar_out_erp()
        except Exception as e:
            # Error no crítico: el ETL ya completó su carga; el .out se reintentará
            logger.error(f'Error en procesador .out (no critico): {e}')

    except Exception as e:
        logger.error(f'Error critico en el ciclo principal: {e}', exc_info=True)

    logger.info('ETL AUXILIARES ERP - Ciclo finalizado.')
    logger.info('=' * 60)


# =============================================================================
# PUNTO DE ENTRADA
# Cuando el script se ejecuta directamente (no importado como módulo):
#   1. Registra inicio del planificador automático.
#   2. Ejecuta main() de inmediato para no esperar la primera hora.
#   3. Configura schedule para repetir main() cada 1 hora.
#   4. Entra en bucle infinito que comprueba tareas pendientes cada 60 segundos.
# =============================================================================
if __name__ == '__main__':
    logger.info('Automatizacion iniciada: ETL correra cada 1 hora.')
    main()

    schedule.every(1).hours.do(main)

    while True:
        schedule.run_pending()
        time.sleep(60)