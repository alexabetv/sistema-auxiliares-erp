# coding: utf-8
# =============================================================================
# ETL AUX ERP - RindeGastos
# Flujo: Extraccion -> Normalizacion -> Validacion -> (MySQL) -> CSV -> SFTP -> ERP
#        -> respuestas .out -> Panel web
#
# Version: 9.2
#
# CAMBIOS v9.2:
#   - Las rendiciones ingresadas por los trabajadores en el portal del panel
#     ("RendicionPortal", numeros REND-3001 en adelante) se suman a la extraccion y se
#     validan con las mismas reglas; luego quedan marcadas como PROCESADA.
#   - Se publica el catalogo contable en el panel (lo usa el formulario).
#
# CAMBIOS v9.1:
#   - Perfiles de configuracion (--perfil simulado) para correr el modo
#     produccion completo contra el simulador de API/ERP y MySQL/SFTP en Docker.
#   - subir_csv_sftp crea la carpeta in/ si no existe y retorna si tuvo exito;
#     un fallo de transferencia ahora deja la corrida como FALLIDO.
#   - Espera configurable (sftp.espera_respuesta_segundos) antes de leer el .out.
# Autor: Alexabet Villasmil
#
# CAMBIOS v9.0 respecto a v8.3 (correcciones previas a la defensa):
#
#   NUEVO - Modo demo (config.yaml -> modo: demo, o ETL_MODO=demo):
#     Ejecuta el flujo completo SIN la API de RindeGastos, SIN MySQL y SIN el
#     SFTP/ERP de produccion. Lee archivos CSV de entrada, los valida con las
#     mismas reglas, simula el intercambio de archivos con el ERP y publica el
#     resultado REAL en la base de datos del panel web (antes el panel
#     mostraba estados generados al azar).
#
#   FIX - La validacion se hacia ANTES de crear las tablas y sin catalogo de
#     combinaciones: todo quedaba aprobado. Ahora se crea y carga
#     flexfield_combinaciones (produccion) o se lee el catalogo CSV (demo).
#
#   FIX - Los documentos con ERROR se enviaban igual al ERP. Ahora solo se
#     envian los documentos VALIDOS o con ADVERTENCIA; los rechazados quedan
#     en data/salida/errores_validacion.csv con el motivo exacto.
#
#   FIX - Fechas DD/MM/YYYY insertadas en columnas DATE de MySQL (MySQL las
#     rechaza en modo estricto). Ahora se convierten a YYYY-MM-DD.
#
#   FIX - normalizar_cabecera convertia fechas invalidas en vacio (ocultando el
#     error) y eliminaba duplicados en silencio. Ahora el validador los reporta.
#
#   FIX - normalizar_lineas ordenaba el numero de linea como texto ('10' < '2').
#
#   FIX - Bucle 'while True: schedule.run_pending()' sin pausa (CPU al 100%).
#     Reemplazado por un ciclo con time.sleep y opcion --una-vez.
#
#   FIX - Rutas relativas: el ETL solo funcionaba ejecutado desde etl/.
#
#   FIX - mysql.connector, paramiko y la API se importan solo en produccion.
# =============================================================================

import argparse
import os
import re
import sys
import time
import logging
import pandas as pd

from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # modulos propios de src/
from config_etl import CONFIG, ETL_DIR, ruta
import validador_flexfield as validador
import procesador_out_erp
import panel_db
import erp_simulado


# =============================================================================
# LOGGING
# Archivo logs/etl.log (UTF-8, ruta absoluta) + consola.
# =============================================================================
os.makedirs(os.path.join(ETL_DIR, 'logs'), exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler(os.path.join(ETL_DIR, 'logs', 'etl.log'), encoding='utf-8'),
        logging.StreamHandler(sys.stdout),
    ]
)
logger = logging.getLogger(__name__)


# =============================================================================
# CONFIGURACION
# Se lee desde config_etl (config.yaml + config.local.yaml + variables de
# entorno). Todas las rutas son absolutas.
# =============================================================================
MYSQL = CONFIG['mysql']
SFTP  = CONFIG['sftp']

RUTA_CABECERA_API    = ruta('entrada_cabecera')
RUTA_LINEAS_API      = ruta('entrada_lineas')
RUTA_CABECERA_SALIDA = ruta('salida_cabecera')
RUTA_LINEAS_SALIDA   = ruta('salida_lineas')
RUTA_ERRORES_SALIDA  = ruta('salida_errores')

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



# =============================================================================
# NORMALIZACION
# =============================================================================

def _normalizar_fechas(serie):
    """
    Convierte fechas a DD/MM/YYYY. FIX v9.0: si una fecha no se puede
    interpretar (ej: 31/02/2026) se conserva el texto ORIGINAL para que el
    validador la reporte como invalida, en vez de dejarla vacia.
    """
    texto = serie.astype(str).str.strip()
    parseadas = pd.to_datetime(texto, format='%d/%m/%Y', errors='coerce')
    iso = pd.to_datetime(texto, format='%Y-%m-%d', errors='coerce')
    parseadas = parseadas.fillna(iso)
    return parseadas.dt.strftime('%d/%m/%Y').where(parseadas.notna(), serie)


def normalizar_cabecera(df):
    """
    Estandariza el DataFrame de cabecera:
      1. Agrega FECHA_CARGA_ETL con la fecha de ejecucion.
      2. Normaliza las fechas a DD/MM/YYYY (sin ocultar fechas invalidas).
    FIX v9.0: ya no elimina duplicados en silencio; el validador los marca
    como ERROR para que queden registrados.
    """
    logger.info('Normalizando Cabecera...')
    df = df.copy()
    df['FECHA_CARGA_ETL'] = datetime.now().strftime('%d/%m/%Y')
    for col in ['Fecha Factura', 'fecha_factura', 'Fecha Contable', 'fecha_contable']:
        if col in df.columns:
            df[col] = _normalizar_fechas(df[col])
    logger.info(f'Cabecera normalizada: {len(df)} filas')
    return df


def normalizar_lineas(df):
    """
    Ordena las lineas por documento y numero de linea, y las renumera
    1, 2, 3... por documento. FIX v9.0: el orden es NUMERICO ('2' antes que
    '10'); antes se ordenaba como texto.
    """
    logger.info('Normalizando Lineas...')
    df = df.copy()
    col_nro = 'nro_factura' if 'nro_factura' in df.columns else 'Nro Factura'
    col_lin = 'nro_linea'   if 'nro_linea'   in df.columns else 'Nro. Linea'
    if col_nro in df.columns and col_lin in df.columns and len(df):
        orden = pd.to_numeric(df[col_lin], errors='coerce').fillna(0)
        df = df.assign(_orden=orden).sort_values([col_nro, '_orden'], kind='stable')
        df = df.drop(columns='_orden').reset_index(drop=True)
        df[col_lin] = (df.groupby(col_nro).cumcount() + 1).astype(str)
    logger.info(f'Lineas normalizadas: {len(df)} filas')
    return df


def _fecha_iso(val):
    """FIX v9.0: MySQL (columnas DATE) exige YYYY-MM-DD. Retorna None si no es fecha."""
    fecha = validador.parse_fecha(val)
    return fecha.strftime('%Y-%m-%d') if fecha else None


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
    import mysql.connector   # solo se necesita en modo produccion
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

    # FIX v9.0: catalogo de combinaciones contables. Antes NO se creaba en
    # ningun lado y el validador aprobaba todo en "modo permisivo".
    cursor.execute(
        'CREATE TABLE IF NOT EXISTS flexfield_combinaciones ('
        'seg1_compania VARCHAR(10) NOT NULL,'
        'seg2_cuenta   VARCHAR(20) NOT NULL,'
        'seg3_ceco     VARCHAR(10) NOT NULL,'
        'descripcion   VARCHAR(200),'
        "vigente       CHAR(1) DEFAULT 'S',"
        'PRIMARY KEY (seg1_compania, seg2_cuenta, seg3_ceco)'
        ')'
    )
    cursor.execute('SELECT COUNT(*) FROM flexfield_combinaciones')
    if cursor.fetchone()[0] == 0:
        maestro = ruta('catalogo_combinaciones')
        if os.path.exists(maestro):
            df_cat = pd.read_csv(maestro, sep=';', dtype=str, keep_default_na=False, encoding='utf-8-sig')
            cursor.executemany(
                'INSERT INTO flexfield_combinaciones '
                '(seg1_compania, seg2_cuenta, seg3_ceco, descripcion, vigente) VALUES (%s,%s,%s,%s,%s)',
                [(r.seg1_compania, r.seg2_cuenta, r.seg3_ceco, r.descripcion, r.vigente or 'S')
                 for r in df_cat.itertuples()]
            )
            logger.info(f'flexfield_combinaciones cargada desde {maestro}: {len(df_cat)} filas')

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
                    # FIX v9.0: MySQL (DATE) exige YYYY-MM-DD; antes se enviaba DD/MM/YYYY
                    _fecha_iso(r.get('fecha_factura')     or r.get('Fecha Factura')),
                    _fecha_iso(r.get('fecha_contable')    or r.get('Fecha Contable')),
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
    os.makedirs(os.path.dirname(RUTA_CABECERA_SALIDA), exist_ok=True)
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
        return True

    import paramiko   # solo se necesita en modo produccion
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
        # FIX v9.1: si la carpeta in/ no existe, sftp.put fallaba. Se crea.
        try:
            sftp.stat(ruta_in)
        except IOError:
            sftp.mkdir(ruta_in.rstrip('/'))
            logger.info(f"SFTP: carpeta {ruta_in} creada")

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
        return True
    except Exception as e:
        # FIX v9.1: antes el error se registraba pero el ciclo informaba exito.
        logger.error(f"Error SFTP: {e}")
        return False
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
# SALIDAS DE VALIDACION
# =============================================================================

def escribir_errores_csv(hallazgos):
    """Escribe data/salida/errores_validacion.csv con cada error/advertencia."""
    os.makedirs(os.path.dirname(RUTA_ERRORES_SALIDA), exist_ok=True)
    df = pd.DataFrame(hallazgos, columns=['nro_factura', 'nro_linea', 'nivel', 'detalle'])
    df.to_csv(RUTA_ERRORES_SALIDA, sep=';', index=False, encoding='utf-8-sig')
    logger.info(f'Errores de validacion: {len(df)} hallazgos -> {RUTA_ERRORES_SALIDA}')


def imprimir_resumen(df_cab_val, resumen, hallazgos, n_enviados, n_respuestas, duracion_ms):
    """Resumen legible en consola (pensado para mostrar en vivo en la defensa)."""
    linea = '=' * 72
    print('\n' + linea)
    print(' RESULTADO DE LA VALIDACION')
    print(linea)
    print(f" Documentos procesados : {len(df_cab_val)}")
    print(f" Aprobados (VALIDO)    : {resumen['cab_validas']}")
    print(f" Con observaciones     : {resumen['cab_advertencias']}  (se envian, quedan PENDIENTES)")
    print(f" Rechazados (ERROR)    : {resumen['cab_errores']}  (NO se envian al ERP)")
    print(f" Lineas con error      : {resumen['lin_errores']} de "
          f"{resumen['lin_validas'] + resumen['lin_advertencias'] + resumen['lin_errores']}")
    print(f" Enviados al ERP       : {n_enviados}   |   Respuestas del ERP: {n_respuestas}")
    print(f" Duracion              : {duracion_ms} ms")
    errores = [h for h in hallazgos if h['nivel'] == validador.ERROR]
    advertencias = [h for h in hallazgos if h['nivel'] == validador.ADVERTENCIA]
    for titulo, lista in (('ERRORES', errores), ('ADVERTENCIAS', advertencias)):
        if lista:
            print('-' * 72)
            print(f' {titulo}:')
            for h in lista:
                donde = h['nro_factura'] + (f" linea {h['nro_linea']}" if h['nro_linea'] else '')
                print(f'   {donde:<22} {h["detalle"]}')
    print(linea)
    print(f' Detalle completo: {RUTA_ERRORES_SALIDA}')
    print(linea + '\n')


# =============================================================================
# EXTRACCION
# =============================================================================

def extraer(modo, opciones):
    """
    Produccion: API RindeGastos v1+v2 (con respaldo en los CSV locales).
    Demo: copia los archivos de entrada (por defecto data/demo/) a
    data/entrada/, igual que si vinieran de la API, y los lee.
    """
    if modo == 'produccion':
        from rinde_gastos import generar_csvs_desde_api
        df_cab, df_lin = generar_csvs_desde_api()
        if len(df_cab) > 0:
            return df_cab, df_lin, 'API RindeGastos v1+v2'
        logger.info('API sin datos. Se usan los CSV locales de data/entrada/.')
        return leer_csv(RUTA_CABECERA_API, 'Cabecera'), leer_csv(RUTA_LINEAS_API, 'Lineas'), 'CSV local'

    origen_cab = os.path.abspath(opciones.cabecera) if opciones.cabecera else ruta('demo_cabecera')
    origen_lin = os.path.abspath(opciones.lineas) if opciones.lineas else ruta('demo_lineas')
    df_cab = leer_csv(origen_cab, 'Cabecera')
    df_lin = leer_csv(origen_lin, 'Lineas')
    os.makedirs(os.path.dirname(RUTA_CABECERA_API), exist_ok=True)
    df_cab.to_csv(RUTA_CABECERA_API, sep=';', index=False, encoding='utf-8-sig')
    df_lin.to_csv(RUTA_LINEAS_API, sep=';', index=False, encoding='utf-8-sig')
    return df_cab, df_lin, f'archivos {os.path.basename(origen_cab)} / {os.path.basename(origen_lin)}'


# =============================================================================
# MAIN
# Pasos del ciclo:
#   1. Extraccion (API o archivos de entrada)
#   2. Normalizacion
#   3. Catalogo de combinaciones + validacion
#   4. Persistencia en MySQL (solo produccion)
#   5. CSV para el ERP, SOLO con documentos no rechazados
#   6. Transferencia SFTP y lectura de respuestas .out (real o simulada)
#   7. Publicacion del resultado en el panel web
# =============================================================================

def main(opciones):
    inicio = time.time()
    modo = (opciones.modo or CONFIG['modo']).lower()
    cfg_val = CONFIG['validacion']
    logger.info('=' * 60)
    logger.info(f'ETL AUX ERP - Iniciando ciclo (modo {modo.upper()})')
    logger.info('=' * 60)

    conn_mysql = None
    panel = None
    try:
        logger.info('--- PASO 1: Extraccion ---')
        df_cab, df_lin, origen = extraer(modo, opciones)
        logger.info(f'Origen de los datos: {origen}')

        # Rendiciones ingresadas por los trabajadores en el portal del panel:
        # entran como un sistema de origen mas y se validan con las mismas reglas.
        numeros_portal = []
        if not opciones.sin_panel:
            panel = panel_db.conectar(CONFIG['database_url'], ruta('panel_sqlite'))
            cab_portal, lin_portal, numeros_portal = panel_db.leer_rendiciones_portal(panel)
            if numeros_portal:
                df_cab = pd.concat([df_cab, cab_portal], ignore_index=True)
                df_lin = pd.concat([df_lin, lin_portal], ignore_index=True)
                origen += f' + {len(numeros_portal)} del portal'

        if len(df_cab) == 0:
            logger.info('No hay documentos para procesar. Fin del ciclo.')
            return 0

        logger.info('--- PASO 2: Normalizacion ---')
        df_cab = normalizar_cabecera(df_cab)
        df_lin = normalizar_lineas(df_lin)

        logger.info('--- PASO 3: Validacion ---')
        catalogo = None
        if modo == 'produccion':
            conn_mysql = conectar_mysql()
            crear_tablas(conn_mysql)
        else:
            catalogo = validador.cargar_combinaciones_csv(ruta('catalogo_combinaciones'))
        df_cab_val, df_lin_val, resumen = validador.validar_csv(
            df_cab, df_lin, conn=conn_mysql, combinaciones=catalogo,
            tolerancia=float(cfg_val.get('tolerancia_cuadratura', 1)),
            divisas_permitidas=cfg_val.get('divisas_permitidas'),
            exigir_catalogo=bool(cfg_val.get('exigir_catalogo', True)),
        )
        hallazgos = validador.detalle_mensajes(df_cab_val, df_lin_val)
        escribir_errores_csv(hallazgos)

        if conn_mysql is not None:
            logger.info('--- PASO 4: Insertando en MySQL ---')
            cab_ins = insertar_cabecera(df_cab_val, conn_mysql)
            lin_ins = insertar_lineas(df_lin_val, conn_mysql)
            registrar_control(conn_mysql, cab_ins, lin_ins, 'ok',
                              f"Cab[V:{resumen['cab_validas']} A:{resumen['cab_advertencias']} "
                              f"E:{resumen['cab_errores']}]")

        logger.info('--- PASO 5: Generando CSV para el ERP (sin documentos rechazados) ---')
        df_cab_ok, df_lin_ok, rechazados = validador.documentos_enviables(df_cab_val, df_lin_val)
        if rechazados:
            logger.warning(f'{len(rechazados)} documentos retenidos por errores: {", ".join(sorted(rechazados))}')
        n_cab, n_lin = generar_csv_salida(df_cab_ok, df_lin_ok)

        logger.info('--- PASO 6: Transferencia al ERP y respuestas ---')
        registros_erp = []
        envio_ok = True
        if modo == 'produccion':
            envio_ok = subir_csv_sftp(n_cab, n_lin)
            conn_mysql.close()
            conn_mysql = None
            espera = float(SFTP.get('espera_respuesta_segundos') or 0)
            if envio_ok and n_cab > 0 and espera > 0:
                logger.info(f'Esperando {espera:.0f} s la respuesta .out del ERP...')
                time.sleep(espera)
            try:
                registros_erp = procesador_out_erp.procesar_out_erp()
            except Exception as e:
                logger.error(f'Error en procesador .out (no critico): {e}')
        elif n_cab > 0:
            carpeta = ruta('sftp_simulado')
            erp_simulado.transferir(RUTA_CABECERA_SALIDA, RUTA_LINEAS_SALIDA, carpeta)
            carpeta_out = erp_simulado.procesar_en_erp(carpeta)
            registros_erp = procesador_out_erp.procesar_out_local(carpeta_out)

        duracion_ms = int((time.time() - inicio) * 1000)
        hay_errores = resumen['cab_errores'] > 0 or resumen['lin_errores'] > 0
        estado_corrida = 'FALLIDO' if not envio_ok else 'CON_ERRORES' if hay_errores else 'EXITOSO'
        if not envio_ok:
            logger.error('No se pudieron transferir los archivos al ERP. Corrida marcada como FALLIDO.')

        if not opciones.sin_panel:
            logger.info('--- PASO 7: Publicando resultados en el panel web ---')
            panel = panel or panel_db.conectar(CONFIG['database_url'], ruta('panel_sqlite'))
            if opciones.limpiar_panel or CONFIG['panel'].get('limpiar_antes_de_publicar'):
                panel_db.limpiar_panel(panel)
            panel_db.publicar_validacion(panel, df_cab_val, df_lin_val, enviado=envio_ok)
            panel_db.publicar_respuestas_erp(panel, registros_erp)
            panel_db.registrar_control(panel, estado_corrida, len(df_cab_val), duracion_ms)
            # Catalogo para el formulario del portal (en produccion se valida
            # contra MySQL, que se carga desde este mismo CSV maestro)
            panel_db.publicar_catalogo(
                panel, catalogo or validador.cargar_combinaciones_csv(ruta('catalogo_combinaciones')))
            panel_db.marcar_portal_procesadas(panel, numeros_portal)

        imprimir_resumen(df_cab_val, resumen, hallazgos, n_cab if envio_ok else 0,
                         len(registros_erp), duracion_ms)
        return 0 if envio_ok else 1

    except Exception as e:
        logger.error(f'Error critico en el ciclo principal: {e}', exc_info=True)
        if not opciones.sin_panel:
            try:
                panel = panel or panel_db.conectar(CONFIG['database_url'], ruta('panel_sqlite'))
                panel.rollback()
                panel_db.registrar_control(panel, 'FALLIDO', 0, int((time.time() - inicio) * 1000))
            except Exception as e2:
                logger.error(f'No se pudo registrar la corrida fallida en el panel: {e2}')
        return 1
    finally:
        if conn_mysql is not None:
            conn_mysql.close()
        if panel is not None:
            panel.close()
        logger.info('ETL AUX ERP - Ciclo finalizado.')


def _argumentos(argv=None):
    p = argparse.ArgumentParser(description='ETL Auxiliares ERP')
    p.add_argument('--modo', choices=['demo', 'produccion'], help='Sobreescribe el modo de config.yaml')
    p.add_argument('--perfil', help="Perfil de config/perfiles/ (ej: 'simulado'); lo lee config_etl")
    p.add_argument('--cabecera', help='CSV de cabecera a validar (modo demo)')
    p.add_argument('--lineas', help='CSV de lineas a validar (modo demo)')
    p.add_argument('--una-vez', action='store_true', help='Ejecuta un solo ciclo y termina')
    p.add_argument('--cada-horas', type=float, default=1.0, help='Intervalo entre ciclos (default 1 h)')
    p.add_argument('--limpiar-panel', action='store_true', help='Borra las facturas del panel antes de publicar')
    p.add_argument('--sin-panel', action='store_true', help='No publica en la base del panel')
    return p.parse_args(argv)


if __name__ == '__main__':
    opciones = _argumentos()
    modo = (opciones.modo or CONFIG['modo']).lower()
    if opciones.una_vez or modo == 'demo':
        sys.exit(main(opciones))

    # FIX v9.0: ciclo programado con pausa (antes: while True sin sleep, CPU 100%)
    intervalo = max(opciones.cada_horas, 0.01) * 3600
    logger.info(f'Automatizacion iniciada: el ETL correra cada {opciones.cada_horas} hora(s).')
    while True:
        main(opciones)
        opciones.limpiar_panel = False
        time.sleep(intervalo)
