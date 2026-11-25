# coding: utf-8
# =============================================================================
# rinde_gastos.py - Adaptador API RindeGastos v1 + v2
# Version: 4.9.7
#
# CAMBIOS v4.9.7:
#    - La configuracion se lee via config_etl (ya no depende de la carpeta
#      desde donde se ejecuta el script).
#    - _desc() elimina saltos de linea y tabulaciones de las descripciones.
#
# CAMBIOS v4.9.6 respecto a v4.9.5:
#
#    FIX - Descripciones truncadas a 200 caracteres:
#      El ERP destino soporta un máximo de 200 caracteres en los campos de
#      descripción. Se agrega el helper _desc() que aplica str.strip()[:200]
#      y se usa en todos los puntos donde se asigna el campo 'descripcion'
#      tanto en cabecera (ERs y SOLs) como en líneas de detalle e IVA.
#      Esto garantiza que ningún texto supere el límite antes de enviarse
#      al ETL principal, a MySQL y a los CSV de salida.
#
# CAMBIOS v4.9.5 respecto a versiones anteriores:
#   - IVA normal  → linea gasto usa monto NETO + linea separada _CUENTA_IVA
#   - OTHER TAX   → su monto se SUMA al neto de la linea de gasto (sin linea separada)
#   - Exento/sin impuesto → neto = total
#   - Cabecera importe_factura = suma de todas las lineas del ER para cuadrar
# =============================================================================

# ─────────────────────────────────────────────────────────────────────────────
# IMPORTACIONES
# Librerías estándar: logging para registro de eventos, os para rutas de archivo,
# time para esperas entre reintentos, yaml para leer la configuración centralizada.
# Librerías de terceros: pandas para DataFrames, requests para llamadas HTTP,
# datetime/timedelta para cálculo del rango histórico de consulta.
# concurrent.futures para descarga paralela de gastos individuales por ER.
# ─────────────────────────────────────────────────────────────────────────────
import logging
import os
import time
import yaml
import pandas as pd
import requests
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor, as_completed

logger = logging.getLogger(__name__)

# ─────────────────────────────────────────────────────────────────────────────
# CONFIGURACION GLOBAL
# Lee config/config.yaml y extrae los bloques de configuración por API y negocio.
# _V1  : credenciales y parámetros de la API v1 (Expense Reports y Users)
# _V2  : credenciales y parámetros de la API v2 (Funds Request / SOLs)
# _NEG : parámetros del negocio (compañía, cuentas contables, tipo línea, etc.)
# _MAX_WORKERS    : hilos paralelos máximos para descarga de gastos por ER
# _ANO_ACTUAL     : año en curso como string, usado como seg6 por defecto
# _CUENTA_IVA     : cuenta contable destino para líneas de IVA separadas
# DIAS_HISTORICOS : ventana de días hacia atrás para consultar las APIs
# _PARAM_DESDE/HASTA : fechas formateadas para los filtros de paginación
# ─────────────────────────────────────────────────────────────────────────────
# FIX v4.9.7: la configuracion se carga desde config_etl (ruta absoluta +
# config.local.yaml opcional), asi el script funciona desde cualquier carpeta.
from config_etl import CONFIG as _CFG

_V1  = _CFG['rindegastos_v1']
_V2  = _CFG['rindegastos_v2']
_NEG = _CFG['negocio']

_MAX_WORKERS = 10
_ANO_ACTUAL  = str(datetime.now().year)
_CUENTA_IVA  = '110221020'

DIAS_HISTORICOS_RENDICIONES = 60

_FECHA_HASTA = datetime.now()
_FECHA_DESDE = _FECHA_HASTA - timedelta(days=DIAS_HISTORICOS_RENDICIONES)
_PARAM_DESDE = _FECHA_DESDE.strftime('%Y-%m-%d')
_PARAM_HASTA = _FECHA_HASTA.strftime('%Y-%m-%d')


# =============================================================================
# HELPERS DE FECHAS PARA FILTROS API
# Construyen el diccionario de parámetros de fecha para incluir en la query
# string de cada paginación. Los nombres de los parámetros se leen del YAML
# para permitir configuración sin modificar código.
# =============================================================================

def _date_params_v1():
    """
    Retorna diccionario {param_desde: fecha, param_hasta: fecha} para API v1.
    Si no está configurado el parámetro 'date_param_desde' retorna {} (sin filtro).
    """
    desde = _V1.get('date_param_desde', 'StartDate')
    hasta  = _V1.get('date_param_hasta', 'EndDate')
    if not desde:
        return {}
    return {desde: _PARAM_DESDE, hasta: _PARAM_HASTA}


def _date_params_v2():
    """
    Retorna diccionario {param_desde: fecha, param_hasta: fecha} para API v2.
    Si no está configurado el parámetro 'date_param_desde' retorna {} (sin filtro).
    """
    desde = _V2.get('date_param_desde', 'StartDate')
    hasta  = _V2.get('date_param_hasta', 'EndDate')
    if not desde:
        return {}
    return {desde: _PARAM_DESDE, hasta: _PARAM_HASTA}


# =============================================================================
# HELPERS HTTP
# Funciones de bajo nivel para comunicación con las APIs REST de RindeGastos.
# =============================================================================

def _get(base_url, api_key, endpoint, params=None, max_retries=3, timeout=30):
    """
    Ejecuta una petición HTTP GET autenticada con reintentos exponenciales.

    Construye la URL concatenando base_url + endpoint y agrega el header de
    autorización Bearer. En cada intento:
      - Si el servidor responde con 404 loguea error y retorna None de inmediato.
      - Si responde con otro código HTTP error, loguea advertencia y reintenta.
      - Si hay timeout o excepción genérica, loguea advertencia y reintenta.
      - Entre reintentos aplica espera exponencial: 2^intento segundos.

    Retorna el JSON parseado del response o None si todos los reintentos fallan.
    """
    url = f"{base_url.rstrip('/')}/{endpoint.lstrip('/')}"
    headers = {
        'Authorization': f'Bearer {api_key}',
        'Content-Type':  'application/json',
        'Accept':        'application/json',
    }
    for intento in range(1, max_retries + 1):
        try:
            resp = requests.get(url, headers=headers, params=params or {}, timeout=timeout)
            resp.raise_for_status()
            return resp.json()
        except requests.exceptions.HTTPError:
            if resp.status_code == 404:
                logger.error(f'Endpoint no encontrado (404): {url}')
                return None
            logger.warning(f'HTTP {resp.status_code} en {url} (intento {intento})')
        except requests.exceptions.Timeout:
            logger.warning(f'Timeout en {url} (intento {intento})')
        except Exception as e:
            logger.warning(f'Error {e} en {url} (intento {intento})')
        if intento < max_retries:
            time.sleep(2 ** intento)
    logger.error(f'Todos los reintentos fallaron para {url}')
    return None


def _paginar(base_url, api_key, endpoint, clave_lista,
             params_extra=None, page_size=100, max_retries=3, timeout=30):
    """
    Pagina un endpoint REST acumulando todos los registros de todas las páginas.

    En cada iteración:
      1. Construye params con 'page' y 'pageSize' más cualquier filtro adicional.
      2. Llama a _get() para obtener la página actual.
      3. Extrae la lista de items usando clave_lista.
      4. Acumula los items en la lista 'todos'.
      5. Lee Records.Pages para saber si hay más páginas disponibles.
      6. Si la página no devuelve items o se alcanza el total de páginas, para.

    Retorna la lista acumulada de todos los registros de todas las páginas.
    """
    todos  = []
    pagina = 1
    while True:
        params = {'page': pagina, 'pageSize': page_size}
        if params_extra:
            params.update(params_extra)
        datos = _get(base_url, api_key, endpoint, params, max_retries, timeout)
        if datos is None:
            logger.error(f'Error en pagina {pagina} de {endpoint}')
            break
        items = datos.get(clave_lista, [])
        if not items:
            logger.info(f'{endpoint} pagina {pagina} - sin mas datos')
            break
        logger.info(f'{endpoint} pagina {pagina} - {len(items)} registros')
        todos.extend(items)
        total_pages = datos.get('Records', {}).get('Pages', 1)
        if pagina >= total_pages:
            break
        pagina += 1
    logger.info(f'{endpoint} total: {len(todos)} registros')
    return todos


# =============================================================================
# DESCARGA PARALELA DE GASTOS
# Descarga los gastos individuales de múltiples Expense Reports en paralelo
# usando ThreadPoolExecutor para reducir el tiempo total de extracción.
# =============================================================================

def _extraer_lista_gastos(datos, er_id):
    """
    Extrae la lista de gastos del response JSON de getExpenses probando
    múltiples claves conocidas de la API (Expenses, data, Results, etc.).
    Si el response es directamente una lista lo retorna tal cual.
    Si ninguna clave produce una lista, loguea advertencia y retorna [].
    """
    if datos is None:
        return []
    if isinstance(datos, list):
        return datos
    for clave in ('Expenses', 'expenses', 'data', 'Data', 'items', 'Items',
                  'ExpenseList', 'expenseList', 'Results', 'results'):
        val = datos.get(clave)
        if val and isinstance(val, list):
            return val
    logger.warning(
        f'ER {er_id}: no se encontro lista de gastos en response. '
        f'Claves disponibles: {list(datos.keys())}'
    )
    return []


def _descargar_gastos_paralelo(er_ids):
    """
    Descarga los gastos individuales de múltiples ERs en paralelo con
    ThreadPoolExecutor usando _MAX_WORKERS hilos simultáneos.

    Por cada ER:
      1. Llama a getExpenses con ReportId como parámetro.
      2. Filtra los gastos para asegurarse que pertenecen al ER correcto.
      3. Si el filtrado deja lista vacía usa los gastos sin filtrar (API inconsistente).

    Loguea progreso cada 50 ERs completados y al finalizar.
    Retorna diccionario {er_id: [lista_gastos]}.
    """
    if not er_ids:
        return {}

    resultado = {}
    total = len(er_ids)
    logger.info(f'Descargando gastos de {total} rendiciones unicas ({_MAX_WORKERS} workers)...')

    def _fetch_uno(er_id):
        # Obtener gastos del ER específico via API v1
        datos = _get(
            _V1['api_url'], _V1['api_key'],
            'getExpenses',
            {'ReportId': er_id},
            max_retries=_V1.get('max_retries', 3),
            timeout=_V1.get('timeout', 30),
        )
        gastos_raw = _extraer_lista_gastos(datos, er_id)
        # Filtrar gastos que pertenezcan explícitamente a este ER
        gastos_filtrados = [
            g for g in gastos_raw
            if str(g.get('ExpenseReportId') or g.get('ReportId') or er_id) == str(er_id)
        ]
        return er_id, gastos_filtrados if gastos_filtrados else gastos_raw

    completados = 0
    with ThreadPoolExecutor(max_workers=_MAX_WORKERS) as executor:
        futuros = {executor.submit(_fetch_uno, er_id): er_id for er_id in er_ids}
        for futuro in as_completed(futuros):
            try:
                er_id, gastos = futuro.result()
                resultado[er_id] = gastos
            except Exception as e:
                er_id = futuros[futuro]
                logger.error(f'Error gastos ER {er_id}: {e}')
                resultado[er_id] = []
            completados += 1
            if completados % 50 == 0 or completados == total:
                logger.info(f'Gastos descargados: {completados}/{total}')

    logger.info(f'Descarga paralela completa: {len(resultado)} ERs unicos')
    return resultado


# =============================================================================
# HELPERS DE FORMATO Y EXTRACCION
# Funciones utilitarias para normalizar valores extraídos del JSON de la API
# antes de construir los DataFrames de cabecera y líneas.
# =============================================================================

def _rut(obj, catalogo):
    """
    Obtiene el RUT del empleado desde el objeto API.
    Primero intenta el campo EmployeeIdentification del propio objeto.
    Si está vacío, busca en el catálogo local por EmployeeId.
    Retorna string vacío si no encuentra ninguno.
    """
    rut = str(obj.get('EmployeeIdentification') or '').strip()
    if rut:
        return rut
    uid = str(obj.get('EmployeeId') or '').strip()
    if uid and uid in catalogo:
        return catalogo[uid].get('rut', '')
    return ''


def _nombre(obj, catalogo):
    """
    Obtiene el nombre completo del empleado desde el objeto API.
    Primero intenta el campo EmployeeName del propio objeto.
    Si está vacío, busca en el catálogo local por EmployeeId.
    Retorna string vacío si no encuentra ninguno.
    """
    nombre = str(obj.get('EmployeeName') or '').strip()
    if nombre:
        return nombre
    uid = str(obj.get('EmployeeId') or '').strip()
    if uid and uid in catalogo:
        return catalogo[uid].get('nombre', '')
    return ''


def _fmt_fecha(raw):
    """
    Convierte una fecha cruda (string, timestamp, etc.) al formato DD/MM/YYYY.
    Usa pandas.to_datetime con errors='coerce' para manejar formatos variados.
    Retorna string vacío si el valor no es parseable o es None/vacío.
    """
    if not raw:
        return ''
    try:
        dt = pd.to_datetime(str(raw).strip(), errors='coerce')
        return '' if pd.isna(dt) else dt.strftime('%d/%m/%Y')
    except Exception:
        return ''


def _a_float(val):
    """
    Convierte un valor a float tolerando coma como separador decimal.
    Retorna 0.0 si el valor es None, vacío o no numérico.
    """
    try:
        return float(str(val).replace(',', '.').strip())
    except (ValueError, AttributeError):
        return 0.0


def _fmt_monto(val, div='CLP'):
    """
    Formatea un monto para su inclusión en los DataFrames intermedios:
      - CLP : entero sin decimales como string (ej: '15000')
      - Otras divisas: dos decimales con coma decimal (ej: '1500,50')
    Retorna '0' si el valor no es convertible a float.
    """
    try:
        f = float(str(val).replace(',', '.').strip())
        if str(div).strip().upper() == 'CLP':
            return str(int(round(f)))
        return f'{f:.2f}'.replace('.', ',')
    except (ValueError, AttributeError):
        return '0'


def _seg_o_cero(val):
    """
    Retorna el valor del segmento contable como string o '0' si está vacío.
    Usado para campos seg1..seg10 donde el ERP requiere valor neutro numérico.
    """
    if val is None:
        return '0'
    s = str(val).strip()
    return '0' if s.lower() in ('', 'none', 'nan', 'nat') else s


def _seg_o_vacio(val):
    """
    Retorna el valor del segmento contable como string o '' si está vacío o es '0'.
    Usado para segmentos opcionales donde el vacío es semánticamente válido.
    """
    if val is None:
        return ''
    s = str(val).strip()
    return '' if s.lower() in ('', 'none', 'nan', 'nat', '0') else s


def _desc(val):
    """
    FIX v4.9.6 - Normaliza y trunca una descripción al límite del ERP.

    Pasos:
      1. Si val es None o vacío retorna string vacío.
      2. Convierte a string y aplica strip() para eliminar espacios extremos.
      3. Trunca a 200 caracteres máximo para respetar el límite del campo
         de descripción en el ERP destino (cabecera y líneas).

    Se usa en todos los puntos donde se asigna el campo 'descripcion'
    para garantizar que nunca llegue un valor más largo al ETL principal.
    """
    if not val:
        return ''
    # FIX v4.9.7: los saltos de linea dentro de la descripcion rompian el CSV
    # plano que lee el ERP (una fila quedaba partida en dos).
    return ' '.join(str(val).split())[:200]


def _extraer_monto_total(g):
    """
    Busca el monto total del gasto en múltiples campos conocidos del JSON
    (Total, Amount, GrossAmount, TotalAmount, AmountTotal).
    Retorna el primer valor mayor a 0 encontrado, o 0.0 si ninguno aplica.
    """
    for campo in ('Total', 'total', 'Amount', 'amount', 'GrossAmount', 'grossAmount',
                  'TotalAmount', 'totalAmount', 'AmountTotal', 'amountTotal'):
        val = _a_float(g.get(campo) or 0)
        if val > 0:
            return val
    return 0.0


def _extraer_monto_neto(g):
    """
    Busca el monto neto (sin impuesto) del gasto en múltiples campos conocidos
    (Net, NetAmount, BaseAmount, SubTotal, Subtotal).
    Retorna el primer valor mayor a 0 encontrado, o 0.0 si ninguno aplica.
    """
    for campo in ('Net', 'net', 'NetAmount', 'netAmount', 'AmountNet', 'amountNet',
                  'BaseAmount', 'baseAmount', 'SubTotal', 'subTotal', 'Subtotal', 'subtotal'):
        val = _a_float(g.get(campo) or 0)
        if val > 0:
            return val
    return 0.0


def _extraer_monto_tax(g):
    """
    Busca el monto de impuesto del gasto en múltiples campos conocidos
    (Tax, TaxAmount, IVA, VATAmount, TaxTotal).
    Retorna el primer valor mayor a 0 encontrado, o 0.0 si ninguno aplica.
    """
    for campo in ('Tax', 'tax', 'TaxAmount', 'taxAmount', 'IVA', 'iva',
                  'VATAmount', 'vatAmount', 'TaxTotal', 'taxTotal'):
        val = _a_float(g.get(campo) or 0)
        if val > 0:
            return val
    return 0.0


def _clasificar_impuesto(g):
    """
    Clasifica el tipo de impuesto de un gasto individual retornando
    la tupla (es_iva_normal, es_other_tax):

      es_iva_normal = True  → IVA estándar: se genera línea contable separada
                              con cuenta _CUENTA_IVA y monto = tax_g.
      es_other_tax  = True  → Impuesto no estándar: su monto se suma al neto
                              de la línea de gasto, sin línea contable separada.
      Ambos False           → Exento o sin impuesto: neto = total, sin línea IVA.

    La clasificación se basa en TaxName y TaxType del objeto gasto:
      - Si tax_g <= 0 → exento/sin impuesto.
      - Si TaxName es 'exento' → exento.
      - Si TaxType o TaxName contiene 'other' → other tax.
      - Resto → IVA normal.
    """
    tax_name = str(g.get('TaxName') or g.get('taxName') or '').strip().lower()
    tax_type = str(g.get('TaxType') or g.get('taxType') or '').strip().lower()
    tax_g    = _extraer_monto_tax(g)

    if tax_g <= 0:
        return False, False
    if tax_name == 'exento':
        return False, False
    if 'other' in tax_type or 'other' in tax_name:
        return False, True
    return True, False


def _parsear_extra_fields(extra_list):
    """
    Parsea la lista ExtraFields de un ER o gasto individual extrayendo
    los segmentos contables y atributos genéricos mapeados por nombre:

      centro_de_costo → seg3  (Code o Value del campo)
      programa        → seg4  (Code + nombre para logs)
      proyecto        → seg5  (SelectedValue > ValueText > DisplayValue > Value > Code)
      temporada       → seg6  (Code o Value del campo)
      attribute*      → campos de atributo libre del ERP

    Lógica de resolución de valor por campo:
      - val_contable : Code si existe, si no Value → para seg3/seg4/seg6
      - val_proyecto : SelectedValue > ValueText > DisplayValue > Value > Code → para seg5

    Nota importante: Programa NUNCA alimenta seg5 (proyectos). Son campos distintos.
    Si no se encuentra ningún campo de proyecto, retorna 'proyecto': ''.
    Retorna diccionario con todas las claves extraídas.
    """
    resultado = {}

    # Mapeo de substrings de nombre a claves de resultado para atributos genéricos
    mapeo_attributes = {
        'attribute_category': 'attribute_category',
        'attribute1':  'attribute1',
        'attribute2':  'attribute2',
        'attribute3':  'attribute3',
        'attribute4':  'attribute4',
        'attribute5':  'attribute5',
        'attribute15': 'attribute15',
    }

    for ef in (extra_list or []):
        nombre       = str(ef.get('Name') or '').strip()
        nombre_lower = nombre.lower().replace(' ', '_').replace('-', '_')

        code          = str(ef.get('Code')          or '').strip()
        value         = str(ef.get('Value')         or '').strip()
        selected      = str(ef.get('SelectedValue') or '').strip()
        value_text    = str(ef.get('ValueText')     or '').strip()
        display_value = str(ef.get('DisplayValue')  or '').strip()

        # Para seg3/seg4/seg6 se prefiere el Code (identificador contable)
        val_contable = code if code else value
        # Para seg5 se prefiere SelectedValue que trae el código de proyecto real
        val_proyecto = selected or value_text or display_value or value or code

        # Detectar campo de Centro de Costo (seg3)
        if any(x in nombre_lower for x in ('centro', 'costo', 'ceco', 'cost_center', 'costcenter')):
            resultado['centro_de_costo'] = val_contable
            continue

        # Detectar campo de Programa (seg4) — nunca alimenta seg5
        if any(x in nombre_lower for x in ('programa', 'program')):
            resultado['programa']        = val_contable
            resultado['programa_codigo'] = code
            resultado['programa_nombre'] = value.split(' - ', 1)[-1].strip() if ' - ' in value else value
            logger.debug(f'Programa={code!r} | {value!r}')
            continue

        # Detectar campo de Proyecto (seg5) por múltiples variantes de nombre
        if any(x in nombre_lower for x in (
            'segment5', 'seg5', 'seg5_proyectos', 'proyecto', 'project',
            'proyectos', 'projects', 'segmento_5', 'segmento5',
            'project_code', 'cod_proyecto', 'codigo_proyecto',
        )):
            resultado['proyecto'] = val_proyecto
            logger.debug(f'Proyecto={val_proyecto!r}')
            continue

        # Detectar campo de Temporada (seg6)
        if any(x in nombre_lower for x in ('temporada', 'season', 'temporal')):
            resultado['temporada'] = val_contable
            continue

        # Detectar campos de atributos genéricos del ERP
        for clave, campo in mapeo_attributes.items():
            if clave in nombre_lower:
                resultado[campo] = value if value else code
                break

    # Garantizar que proyecto siempre exista en el resultado aunque sea vacío
    if 'proyecto' not in resultado:
        resultado['proyecto'] = ''
        logger.debug('Proyecto=None')

    return resultado


# =============================================================================
# CATALOGO DE USUARIOS
# Descarga todos los usuarios disponibles en la API v1 y construye un
# diccionario de lookup {EmployeeId: {rut, nombre}} para resolver identidades
# en ERs y SOLs que no incluyen el RUT o nombre directamente.
# =============================================================================

def _obtener_catalogo_usuarios():
    """
    Descarga todos los usuarios de la API v1 (endpoint getUsers) paginando
    hasta obtener el total completo. Por cada usuario extrae:
      - Id          → clave del diccionario
      - Identification → RUT del empleado
      - FirstName + LastName → nombre completo

    Retorna diccionario {str(Id): {'rut': str, 'nombre': str}}.
    Retorna {} si la descarga falla completamente.
    """
    logger.info('Cargando catalogo de usuarios...')
    raw = _paginar(
        _V1['api_url'], _V1['api_key'], 'getUsers', 'Users',
        page_size=_V1.get('page_size', 100),
        max_retries=_V1.get('max_retries', 3),
        timeout=_V1.get('timeout', 30),
    )
    catalogo = {}
    for u in raw:
        uid    = str(u.get('Id') or '').strip()
        rut    = str(u.get('Identification') or '').strip()
        nombre = f"{u.get('FirstName','').strip()} {u.get('LastName','').strip()}".strip()
        if uid:
            catalogo[uid] = {'rut': rut, 'nombre': nombre}
    logger.info(f'Catalogo usuarios: {len(catalogo)} entradas')
    return catalogo


# =============================================================================
# EXPENSE REPORTS (API v1)
# Descarga, deduplica y normaliza los Expense Reports del período histórico.
# =============================================================================

def _obtener_expense_reports(catalogo):
    """
    Descarga todos los ExpenseReports del rango histórico configurado,
    deduplica por Id para eliminar duplicados de paginación y descarga
    los gastos individuales de forma paralela para ERs con NbrExpenses > 0.

    Por cada ER normalizado construye un dict con:
      - Identificación: nro_factura (REND-{ReportNumber}), tipo, fechas, proveedor
      - Importes: importe_factura desde ReportTotal (se recalcula luego por suma de líneas)
      - Segmentos desde ExtraFields del ER a nivel cabecera
      - Internos: _gastos, _er_id, _div (se eliminan al construir el DataFrame)

    Retorna lista de dicts normalizados, uno por ER único.
    """
    logger.info(f'Descargando ExpenseReports [{_PARAM_DESDE} -> {_PARAM_HASTA}]...')
    raw = _paginar(
        _V1['api_url'], _V1['api_key'],
        'getExpenseReports', 'ExpenseReports',
        params_extra=_date_params_v1(),
        page_size=_V1.get('page_size', 100),
        max_retries=_V1.get('max_retries', 3),
        timeout=_V1.get('timeout', 30),
    )
    if not raw:
        logger.warning('getExpenseReports: sin registros')
        return []

    # Deduplicar por Id para eliminar registros repetidos entre páginas
    seen_ids  = set()
    raw_unico = []
    for er in raw:
        er_id = str(er.get('Id') or '').strip()
        if er_id and er_id not in seen_ids:
            seen_ids.add(er_id)
            raw_unico.append(er)
        elif not er_id:
            raw_unico.append(er)

    dup = len(raw) - len(raw_unico)
    if dup > 0:
        logger.warning(
            f'ExpenseReports deduplicados: {len(raw)} -> {len(raw_unico)} '
            f'({dup} duplicados eliminados de paginacion)'
        )

    # Identificar ERs que tienen gastos para descarga individual paralela
    ids_para_descargar = []
    for er in raw_unico:
        nbr   = int(er.get('NbrExpenses') or 0)
        er_id = str(er.get('Id') or '').strip()
        if nbr > 0 and er_id:
            ids_para_descargar.append(er_id)

    logger.info(f'ERs que requieren descarga individual de gastos: {len(ids_para_descargar)} de {len(raw_unico)}')

    # Descargar gastos individuales en paralelo para los ERs que los tienen
    gastos_por_id = {}
    if ids_para_descargar:
        gastos_por_id = _descargar_gastos_paralelo(ids_para_descargar)

    resultado = []
    for er in raw_unico:
        # Construir número de factura: REND-{ReportNumber} o REND-{Id} como fallback
        rn = str(er.get('ReportNumber') or er.get('IntegrationInternalCode') or '').strip()
        if not rn:
            eid = str(er.get('Id') or '').strip()
            rn  = eid if eid else None
        if not rn:
            continue

        nro          = rn if rn.upper().startswith('REND-') else f'REND-{rn}'
        er_id        = str(er.get('Id') or '').strip()
        gastos       = gastos_por_id.get(er_id, [])
        extra        = _parsear_extra_fields(er.get('ExtraFields') or [])
        fund_id      = str(er.get('FundId') or '').strip()
        div          = str(er.get('Currency') or 'CLP').strip().upper()
        monto        = _a_float(er.get('ReportTotal') or 0)
        nro_anticipo = f'SOL-{fund_id}' if fund_id and fund_id != '0' else ''
        nro_oc       = nro_anticipo

        resultado.append({
            'nro_factura'         : nro,
            'tipo_documento'      : 'EXPENSE REPORT',
            'desc_tipo_documento' : 'Rendicion de Gastos',
            'fecha_factura'       : _fmt_fecha(er.get('SendDate')),
            'fecha_contable'      : _fmt_fecha(er.get('CloseDate')),
            'nro_proveedor'       : _rut(er, catalogo),
            'nombre_proveedor'    : _nombre(er, catalogo),
            'importe_factura'     : _fmt_monto(monto, div),
            'div_factura'         : div,
            # FIX v4.9.6: _desc() trunca a 200 chars — límite del ERP
            'descripcion'         : _desc(str(er.get('Note') or er.get('Title') or '').strip()),
            'nro_anticipo'        : nro_anticipo,
            'monto_anticipo'      : _fmt_monto(monto, div) if nro_anticipo else '',
            'nro_oc'              : nro_oc,
            'attribute_category'  : extra.get('attribute_category', ''),
            'attribute1'          : extra.get('attribute1', ''),
            'attribute2'          : extra.get('attribute2', ''),
            'attribute3'          : extra.get('attribute3', ''),
            'attribute4'          : extra.get('attribute4', ''),
            'attribute5'          : extra.get('attribute5', ''),
            'attribute15'         : extra.get('attribute15', ''),
            'seg3_ceco_cab'       : '00',
            # Internos: se usan para construir líneas y se eliminan al hacer el DataFrame
            '_gastos'             : gastos,
            '_er_id'              : er_id,
            '_div'                : div,
        })

    logger.info(f'ExpenseReports normalizados: {len(resultado)} unicos')
    return resultado


# =============================================================================
# LINEAS DE GASTO (API v1)
# Construye las líneas contables de detalle para cada Expense Report
# aplicando las reglas de IVA, OTHER TAX y exención.
# =============================================================================

def _construir_lineas_expense(er_item):
    """
    Construye la lista de líneas contables para un Expense Report aplicando
    las siguientes reglas de impuesto por cada gasto individual:

      IVA normal  → 1 línea de gasto con monto NETO + 1 línea IVA con _CUENTA_IVA
      OTHER TAX   → 1 línea de gasto con (neto + tax) sin línea IVA separada
      Exento/sin  → 1 línea de gasto con monto total = neto, sin línea IVA

    Adicionalmente:
      - Si CategoryCode está vacío usa la cuenta genérica de config.yaml.
      - Los segmentos contables (seg3..seg6) se extraen de los ExtraFields del gasto.
      - Si no hay gastos individuales crea una línea de respaldo con el total del ER.
      - FIX v4.9.6: _desc() trunca descripciones a 200 chars en línea de gasto
        y en la descripción de la línea IVA separada.

    Retorna lista de dicts, uno por línea contable.
    """
    nro    = er_item['nro_factura']
    rut    = er_item['nro_proveedor']
    div    = er_item.get('_div', 'CLP')
    gastos = er_item.get('_gastos') or []

    lineas  = []
    nro_lin = 0

    for g in gastos:
        total_g = _extraer_monto_total(g)
        net_g   = _extraer_monto_neto(g)
        tax_g   = _extraer_monto_tax(g)

        es_iva_normal, es_other_tax = _clasificar_impuesto(g)

        # Reconstruir neto si la API solo entrega total e impuesto
        if total_g > 0 and tax_g > 0 and net_g == 0:
            net_g = total_g - tax_g

        # Sin impuesto: neto = total completo
        if total_g > 0 and net_g == 0 and tax_g == 0:
            net_g = total_g

        # OTHER TAX: sumar impuesto al neto, no genera línea separada
        if es_other_tax:
            net_g = net_g + tax_g
            logger.info(f'{nro} gasto_id={g.get("Id")}: OTHER TAX={tax_g} sumado al neto -> linea_neto={net_g}')

        # IVA normal sin neto calculado: derivar como total - tax
        if es_iva_normal and net_g == 0:
            net_g = total_g - tax_g

        # Exento o sin impuesto: garantizar neto = total
        if not es_iva_normal and not es_other_tax and net_g == 0:
            net_g = total_g

        # FIX v4.9.6: truncar descripción del gasto a 200 chars
        descripcion = _desc(str(g.get('Note') or g.get('Description') or g.get('Category') or '').strip())
        fecha_cont  = _fmt_fecha(g.get('IssueDate') or g.get('ExpenseDate') or g.get('Date'))

        # Obtener cuenta contable del gasto; usar cuenta genérica si falta
        seg2 = str(g.get('CategoryCode') or g.get('AccountCode') or '').strip()
        if not seg2 or seg2 == '0':
            logger.warning(
                f'{nro}: CategoryCode vacio gasto_id={g.get("Id")} '
                f'Category={g.get("Category")} -> usando cuenta generica'
            )
            seg2 = _NEG.get('cuenta_gasto_lineas', '110225050')

        # Extraer segmentos contables de los ExtraFields del gasto individual
        extra_g  = _parsear_extra_fields(g.get('ExtraFields') or [])
        seg3     = _seg_o_cero(extra_g.get('centro_de_costo', ''))
        seg4     = extra_g.get('programa', '') or '00000'
        seg5_raw = extra_g.get('proyecto', '')
        seg5     = seg5_raw if seg5_raw and seg5_raw.strip() not in ('', 'none', 'nan', 'nat') else '00000'
        seg6     = extra_g.get('temporada', '') or '0000'

        logger.debug(f'{nro} gasto_id={g.get("Id")}: seg4={seg4} seg5={seg5} seg6={seg6}')

        # Línea de gasto: monto = neto (OTHER TAX ya absorbido en net_g; IVA = solo neto)
        nro_lin += 1
        lineas.append({
            'nro_factura'            : nro,
            'nro_proveedor'          : rut,
            'nro_linea'              : nro_lin,
            'tipo_linea'             : _NEG['tipo_linea'],
            'monto_linea'            : _fmt_monto(net_g, div),
            'div_factura'            : div,
            'fecha_contable'         : fecha_cont,
            'descripcion'            : descripcion,
            'cantidad_facturada'     : 1,
            'precio_unitario'        : _fmt_monto(net_g, div),
            'seg1_compania'          : _NEG['compania'],
            'seg2_cuenta'            : seg2,
            'seg3_ceco'              : seg3,
            'seg4_programas'         : seg4,
            'seg5_proyectos'         : seg5,
            'seg6_temporadas'        : seg6,
            'seg7_futuro1'           : '0000',
            'seg8_futuro2'           : '0000',
            'seg9_futuro3'           : '0000',
            'seg10_analitico'        : '0000',
            'attribute_category_lin' : extra_g.get('attribute_category', ''),
            'attribute1_lin'         : extra_g.get('attribute1', ''),
        })

        # Línea de IVA separada: solo para IVA normal, OTHER TAX ya fue absorbido
        if es_iva_normal:
            nro_lin += 1
            lineas.append({
                'nro_factura'            : nro,
                'nro_proveedor'          : rut,
                'nro_linea'              : nro_lin,
                'tipo_linea'             : _NEG['tipo_linea'],
                'monto_linea'            : _fmt_monto(tax_g, div),
                'div_factura'            : div,
                'fecha_contable'         : fecha_cont,
                # FIX v4.9.6: _desc() garantiza que el prefijo [IVA] + descripción
                # no supere los 200 chars permitidos por el ERP
                'descripcion'            : _desc(f'[IVA] {descripcion}'),
                'cantidad_facturada'     : 1,
                'precio_unitario'        : _fmt_monto(tax_g, div),
                'seg1_compania'          : _NEG['compania'],
                'seg2_cuenta'            : _CUENTA_IVA,
                'seg3_ceco'              : seg3,
                'seg4_programas'         : seg4,
                'seg5_proyectos'         : seg5,
                'seg6_temporadas'        : seg6,
                'seg7_futuro1'           : '0000',
                'seg8_futuro2'           : '0000',
                'seg9_futuro3'           : '0000',
                'seg10_analitico'        : '0000',
                'attribute_category_lin' : extra_g.get('attribute_category', ''),
                'attribute1_lin'         : extra_g.get('attribute1', ''),
            })
            logger.info(f'{nro} lin {nro_lin}: IVA gasto_id={g.get("Id")} total={total_g} neto={net_g} iva={tax_g}')

    # Línea de respaldo cuando el ER no tiene gastos individuales descargados
    if not lineas:
        logger.warning(f'{nro}: sin gastos individuales, creando linea de respaldo con total')
        lineas.append({
            'nro_factura'            : nro,
            'nro_proveedor'          : rut,
            'nro_linea'              : 1,
            'tipo_linea'             : _NEG['tipo_linea'],
            'monto_linea'            : er_item['importe_factura'],
            'div_factura'            : div,
            'fecha_contable'         : er_item['fecha_contable'],
            # _desc() también se aplica aquí para consistencia
            'descripcion'            : _desc(er_item['descripcion'] or 'RENDICION'),
            'cantidad_facturada'     : 1,
            'precio_unitario'        : er_item['importe_factura'],
            'seg1_compania'          : _NEG['compania'],
            'seg2_cuenta'            : _NEG.get('cuenta_gasto_lineas', '110225050'),
            'seg3_ceco'              : '0',
            'seg4_programas'         : '00000',
            'seg5_proyectos'         : '00000',
            'seg6_temporadas'        : '0000',
            'seg7_futuro1'           : '0000',
            'seg8_futuro2'           : '0000',
            'seg9_futuro3'           : '0000',
            'seg10_analitico'        : '0000',
            'attribute_category_lin' : '',
            'attribute1_lin'         : '',
        })

    return lineas


# =============================================================================
# FUNDS REQUEST / SOLs (API v2)
# Descarga y normaliza las Solicitudes de Fondos del período histórico.
# =============================================================================

def _obtener_funds_request(catalogo):
    """
    Descarga todas las SOLs (Solicitudes de Fondos) del rango histórico
    desde la API v2, deduplica por FundId (identificador único de SOL)
    y normaliza cada una como cabecera con tipo_documento = 'PREPAYMENT'.

    Omite SOLs sin FundId o con FundId = '0' ya que no son identificables.
    Por cada SOL construye un dict con segmentos contables desde ExtraFields
    y marca internos _ceco_linea, _fr_raw y _div para uso en _construir_linea_sol.

    FIX v4.9.6: _desc() trunca la descripción a 200 chars.

    Retorna lista de dicts normalizados, uno por SOL única.
    """
    logger.info(f'Descargando FundsRequest v2 (SOL) [{_PARAM_DESDE} -> {_PARAM_HASTA}]...')
    raw = _paginar(
        _V2['api_url'], _V2['api_key'],
        'getFundsRequest', 'FundsRequest',
        params_extra=_date_params_v2(),
        page_size=_V2.get('page_size', 100),
        max_retries=_V2.get('max_retries', 3),
        timeout=_V2.get('timeout', 30),
    )
    if not raw:
        logger.info('getFundsRequest: sin registros')
        return []

    # Deduplicar por FundId, omitiendo SOLs sin identificador válido
    seen_fund_ids = set()
    raw_unico     = []
    for fr in raw:
        fund_id = str(fr.get('FundId') or fr.get('fundId') or '').strip()
        if not fund_id or fund_id == '0':
            logger.warning(f'SOL sin FundId omitida: id={fr.get("Id")}')
            continue
        if fund_id not in seen_fund_ids:
            seen_fund_ids.add(fund_id)
            raw_unico.append(fr)

    logger.info(f'FundsRequest: {len(raw)} descargados -> {len(raw_unico)} unicos')

    resultado = []
    for fr in raw_unico:
        fund_id = str(fr.get('FundId') or fr.get('fundId') or '').strip()
        div     = str(fr.get('Currency') or 'CLP').strip().upper()
        monto   = _a_float(fr.get('Amount') or fr.get('Total') or 0)
        extra   = _parsear_extra_fields(fr.get('ExtraFields') or [])

        resultado.append({
            'nro_factura'         : f'SOL-{fund_id}',
            'tipo_documento'      : 'PREPAYMENT',
            'desc_tipo_documento' : 'Solicitud de Fondos',
            'fecha_factura'       : _fmt_fecha(fr.get('RequestDate') or fr.get('SentDate') or fr.get('SendDate')),
            'fecha_contable'      : _fmt_fecha(fr.get('ClosedDate') or fr.get('CloseDate') or fr.get('ApprovalDate')),
            'nro_proveedor'       : _rut(fr, catalogo),
            'nombre_proveedor'    : _nombre(fr, catalogo),
            'importe_factura'     : _fmt_monto(monto, div),
            'div_factura'         : div,
            # FIX v4.9.6: _desc() trunca a 200 chars — límite del ERP
            'descripcion'         : _desc(str(fr.get('Note') or fr.get('Title') or '').strip()),
            'nro_anticipo'        : '',
            'monto_anticipo'      : '',
            'nro_oc'              : '',
            'attribute_category'  : extra.get('attribute_category', ''),
            'attribute1'          : extra.get('attribute1', ''),
            'attribute2'          : extra.get('attribute2', ''),
            'attribute3'          : extra.get('attribute3', ''),
            'attribute4'          : extra.get('attribute4', ''),
            'attribute5'          : extra.get('attribute5', ''),
            'attribute15'         : extra.get('attribute15', ''),
            'seg3_ceco_cab'       : '00',
            # Internos: se eliminan al construir el DataFrame de cabecera
            '_ceco_linea'         : '0',
            '_fr_raw'             : fr,
            '_div'                : div,
        })

    logger.info(f'FundsRequest procesados: {len(resultado)} unicos')
    return resultado


def _construir_linea_sol(fr_item):
    """
    Construye la línea única de detalle para una SOL (Solicitud de Fondos).

    Extrae los segmentos contables (seg3..seg6) de los ExtraFields de la SOL
    y construye una sola línea contable con el monto total como monto_linea
    y precio_unitario.

    La cuenta contable (seg2) usa la cuenta genérica de config.yaml ya que
    las SOLs no tienen categoría de gasto individual.

    FIX v4.9.6: _desc() garantiza que la descripción no supere 200 chars.

    Retorna lista con un solo dict (lista para uniformidad con _construir_lineas_expense).
    """
    monto  = fr_item['importe_factura']
    div    = fr_item.get('_div', 'CLP')
    fr_raw = fr_item.get('_fr_raw', {})
    extra  = _parsear_extra_fields(fr_raw.get('ExtraFields') or [])

    seg3     = _seg_o_cero(extra.get('centro_de_costo', ''))
    seg4     = extra.get('programa', '') or '00000'
    seg5_raw = extra.get('proyecto', '')
    seg5     = seg5_raw if seg5_raw and seg5_raw.strip() not in ('', 'none', 'nan', 'nat') else '00000'
    seg6     = extra.get('temporada', '') or '0000'

    logger.debug(f'{fr_item["nro_factura"]}: seg4={seg4} seg5={seg5} seg6={seg6}')

    return [{
        'nro_factura'            : fr_item['nro_factura'],
        'nro_proveedor'          : fr_item['nro_proveedor'],
        'nro_linea'              : 1,
        'tipo_linea'             : _NEG['tipo_linea'],
        'monto_linea'            : monto,
        'div_factura'            : div,
        'fecha_contable'         : fr_item['fecha_contable'],
        # FIX v4.9.6: _desc() trunca a 200 chars para consistencia con el ERP
        'descripcion'            : _desc(fr_item['descripcion'] or 'SOLICITUD DE FONDOS'),
        'cantidad_facturada'     : 1,
        'precio_unitario'        : monto,
        'seg1_compania'          : _NEG['compania'],
        'seg2_cuenta'            : _NEG.get('cuenta_gasto_lineas', '110225050'),
        'seg3_ceco'              : seg3,
        'seg4_programas'         : seg4,
        'seg5_proyectos'         : seg5,
        'seg6_temporadas'        : seg6,
        'seg7_futuro1'           : '0000',
        'seg8_futuro2'           : '0000',
        'seg9_futuro3'           : '0000',
        'seg10_analitico'        : '0000',
        'attribute_category_lin' : extra.get('attribute_category', ''),
        'attribute1_lin'         : extra.get('attribute1', ''),
    }]


# =============================================================================
# CONSTRUCCION DE DATAFRAMES
# Transforma las listas de dicts normalizados a DataFrames de pandas
# listos para ser consumidos por el ETL principal.
# =============================================================================

def _construir_df_cabecera(todos, suma_lineas_por_nro=None):
    """
    Construye el DataFrame de cabecera desde la lista combinada de ERs y SOLs.

    Para los ERs recalcula importe_factura como la suma real de sus líneas
    (suma_lineas_por_nro) en lugar del ReportTotal original, para garantizar
    cuadre contable después de aplicar las reglas de IVA y OTHER TAX.

    Limpieza adicional:
      - Deduplica por nro_factura manteniendo el de mayor importe (red de seguridad).
      - Completa columnas del negocio: sucursal, código impuesto, términos, etc.
      - Inicializa segmentos contables con valores neutros correctos.
      - seg4_programas y seg5_proyectos usan '00000' como valor neutro.
      - seg6_temporadas usa el año actual como valor por defecto.

    Retorna DataFrame con todas las cabeceras listas para el ETL.
    """
    if not todos:
        return pd.DataFrame()

    # Eliminar campos internos que no van al DataFrame final
    campos_int = {'_gastos', '_er_id', '_fr_raw', '_ceco_linea', 'seg3_ceco_cab', '_div'}
    filas = [{k: v for k, v in item.items() if k not in campos_int} for item in todos]
    df = pd.DataFrame(filas)

    # Recalcular importe_factura de ERs con la suma real de sus líneas para cuadre contable
    if suma_lineas_por_nro:
        def _recalc(row):
            if row['tipo_documento'] == 'EXPENSE REPORT' and row['nro_factura'] in suma_lineas_por_nro:
                return _fmt_monto(suma_lineas_por_nro[row['nro_factura']], row.get('div_factura', 'CLP'))
            return row['importe_factura']
        df['importe_factura'] = df.apply(_recalc, axis=1)

    # Deduplicar por nro_factura manteniendo el de mayor importe como red de seguridad
    if df.duplicated(subset=['nro_factura']).any():
        n = len(df)
        df['_monto_num'] = pd.to_numeric(df['importe_factura'], errors='coerce').fillna(0)
        df = (df.sort_values('_monto_num', ascending=False)
                .drop_duplicates(subset=['nro_factura'], keep='first')
                .drop(columns=['_monto_num']))
        logger.info(f'Cabecera deduplicada (red de seguridad): {n} -> {len(df)} filas')

    # Completar columnas del negocio con valores por defecto del config.yaml
    df['sucursal']         = _NEG['sucursal']
    df['codigo_impuesto']  = _NEG['codigo_impuesto']
    df['monto_impuesto']   = 0
    df['terminos_pago']    = _NEG['terminos_pago']
    df['grupo_pago']       = _NEG['grupo_pago']
    df['origen']           = _NEG['origen']
    df['unidad_operativa'] = _NEG['unidad_operativa']

    # Inicializar segmentos contables de cabecera con valores neutros correctos
    df['seg1_compania']    = _NEG['compania']
    df['seg2_cuenta']      = _NEG['cuenta_pasivo']
    df['seg3_ceco']        = '00'
    df['seg6_temporadas']  = _ANO_ACTUAL
    df['seg7_futuro1']     = '0000'
    df['seg8_futuro2']     = '0000'
    df['seg9_futuro3']     = '0000'
    df['seg10_analitico']  = '0000'

    # Normalizar seg4 y seg5 garantizando '00000' para valores vacíos/nulos/'0'
    for col in ['seg4_programas', 'seg5_proyectos']:
        if col in df.columns:
            df[col] = df[col].fillna('00000').replace({'': '00000', '0': '00000'}).astype(str)
        else:
            df[col] = '00000'

    logger.info(f'DataFrame cabecera: {len(df)} filas')
    return df.reset_index(drop=True)


def _construir_df_lineas(todas_lineas):
    """
    Construye el DataFrame de líneas desde la lista plana de todas las líneas
    generadas para ERs y SOLs.

    Transformaciones aplicadas:
      1. Ordena por (nro_factura, nro_linea) para consistencia.
      2. Reasigna nro_linea secuencialmente (1, 2, 3...) por factura usando
         groupby + cumcount para eliminar huecos o duplicados.
      3. Normaliza seg2_cuenta y seg3_ceco: '0' para vacíos.
      4. Normaliza seg4_programas: '00000' para vacíos/nulos/'0'.
      5. Normaliza seg5_proyectos: '00000' para vacíos/nulos.
      6. Garantiza existencia de seg6..seg10 con '0000' como valor neutro.
      7. Garantiza existencia de columnas de atributos con '' como valor neutro.

    Retorna DataFrame con todas las líneas listas para el ETL.
    """
    if not todas_lineas:
        return pd.DataFrame()

    df = pd.DataFrame(todas_lineas)
    df = df.sort_values(['nro_factura', 'nro_linea']).reset_index(drop=True)

    # Renumerar líneas secuencialmente por factura para garantizar continuidad
    df['nro_linea'] = df.groupby('nro_factura').cumcount() + 1

    # Normalizar cuentas contables: vacío → '0'
    for col in ['seg2_cuenta', 'seg3_ceco']:
        if col in df.columns:
            df[col] = df[col].fillna('0').replace('', '0').astype(str)

    # Normalizar seg4 (programas): vacío/'0'/nulo → '00000'
    if 'seg4_programas' in df.columns:
        df['seg4_programas'] = df['seg4_programas'].fillna('').astype(str)
        df['seg4_programas'] = df['seg4_programas'].apply(
            lambda v: '00000' if v.strip().lower() in ('', '0', 'none', 'nan', 'nat') else v.strip()
        )

    # Normalizar seg5 (proyectos): vacío/nulo → '00000' (no tocar '0' que puede ser válido)
    if 'seg5_proyectos' in df.columns:
        df['seg5_proyectos'] = df['seg5_proyectos'].fillna('').astype(str)
        df['seg5_proyectos'] = df['seg5_proyectos'].apply(
            lambda v: '00000' if v.strip().lower() in ('', 'none', 'nan', 'nat') else v.strip()
        )
    else:
        df['seg5_proyectos'] = '00000'

    # Garantizar existencia de segmentos futuros y analitico con tipo string
    for col in ['seg6_temporadas', 'seg7_futuro1', 'seg8_futuro2', 'seg9_futuro3', 'seg10_analitico']:
        if col in df.columns:
            df[col] = df[col].astype(str)
        else:
            df[col] = '0000'

    # Garantizar existencia de atributos de línea con string vacío
    for col in ['attribute_category_lin', 'attribute1_lin']:
        if col in df.columns:
            df[col] = df[col].fillna('').astype(str)
        else:
            df[col] = ''

    logger.info(f'DataFrame lineas: {len(df)} filas')
    return df


# =============================================================================
# FUNCION PRINCIPAL
# Orquesta todo el flujo de extracción, transformación y escritura de CSVs.
# =============================================================================

def generar_csvs_desde_api():
    """
    Función de entrada principal del módulo. Orquesta el flujo completo:

      1. Descarga el catálogo de usuarios de API v1.
      2. Descarga ExpenseReports (ERs) de API v1 con sus gastos individuales.
      3. Descarga FundsRequest (SOLs) de API v2.
      4. Combina ERs y SOLs en la lista 'todos'.
      5. Construye las líneas contables para cada documento:
           - ERs → _construir_lineas_expense() con reglas IVA/OTHER TAX/exento
           - SOLs → _construir_linea_sol() con línea única
      6. Calcula suma_lineas_por_nro para recalibrar importe_factura en cabeceras de ERs.
      7. Construye DataFrames de cabecera y líneas con _construir_df_cabecera/lineas().
      8. Guarda ambos DataFrames como CSVs en data/entrada/ para el ETL principal.

    Si cualquier descarga falla loguea el error y continúa con lista vacía.
    Si no hay datos de ninguna fuente retorna dos DataFrames vacíos.

    Retorna tupla (df_cabecera, df_lineas) lista para ser consumida por el ETL.
    """
    logger.info('=== generar_csvs_desde_api: inicio ===')
    logger.info(f'Período consultado: {_PARAM_DESDE} -> {_PARAM_HASTA} ({DIAS_HISTORICOS_RENDICIONES} días)')

    # Paso 1: Catálogo de usuarios para resolver RUT y nombre por EmployeeId
    try:
        catalogo = _obtener_catalogo_usuarios()
    except Exception as e:
        logger.warning(f'Catalogo usuarios fallo: {e}')
        catalogo = {}

    # Paso 2: ExpenseReports de API v1
    try:
        er_list = _obtener_expense_reports(catalogo)
    except Exception as e:
        logger.error(f'getExpenseReports fallo: {e}')
        er_list = []

    # Paso 3: FundsRequest (SOLs) de API v2
    try:
        sol_list = _obtener_funds_request(catalogo)
    except Exception as e:
        logger.error(f'getFundsRequest fallo: {e}')
        sol_list = []

    # Paso 4: Combinar todas las fuentes
    todos = er_list + sol_list
    if not todos:
        logger.warning('generar_csvs_desde_api: sin datos.')
        return pd.DataFrame(), pd.DataFrame()

    # Paso 5: Construir líneas contables por documento
    todas_lineas = []
    for item in todos:
        try:
            if item['tipo_documento'] == 'PREPAYMENT':
                lineas = _construir_linea_sol(item)
            else:
                lineas = _construir_lineas_expense(item)
            todas_lineas.extend(lineas)
        except Exception as e:
            logger.error(f'Error en lineas de {item["nro_factura"]}: {e}')

    # Paso 6: Calcular suma real de líneas por factura para recalibrar cabecera
    suma_lineas_por_nro = {}
    for linea in todas_lineas:
        nro   = linea['nro_factura']
        monto = _a_float(linea.get('monto_linea') or 0)
        suma_lineas_por_nro[nro] = suma_lineas_por_nro.get(nro, 0.0) + monto

    # Paso 7: Construir DataFrames finales
    df_cab = _construir_df_cabecera(todos, suma_lineas_por_nro)
    df_lin = _construir_df_lineas(todas_lineas)

    # Paso 8: Guardar CSVs intermedios en data/entrada/ para el ETL principal
    from config_etl import ruta
    os.makedirs(os.path.dirname(ruta('entrada_cabecera')), exist_ok=True)
    df_cab.to_csv(ruta('entrada_cabecera'), sep=';', index=False, encoding='utf-8-sig')
    df_lin.to_csv(ruta('entrada_lineas'),   sep=';', index=False, encoding='utf-8-sig')
    logger.info(f'CSVs entrada guardados: cab={len(df_cab)} filas, lin={len(df_lin)} filas')

    logger.info('=== generar_csvs_desde_api: fin ===')
    return df_cab, df_lin