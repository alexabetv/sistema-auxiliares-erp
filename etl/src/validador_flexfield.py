# coding: utf-8
# =============================================================================
# validador_flexfield.py - Validacion de documentos y segmentos contables
#
# Version: 2.0
# Autor: Alexabet Villasmil Reyes
#
# CAMBIOS v2.0 respecto a v1.2 (errores detectados en la revision previa a la
# defensa, todos cubiertos por tests/test_validador.py):
#
#   FIX 1 - Catalogo de combinaciones inexistente => "modo permisivo" silencioso.
#     La tabla flexfield_combinaciones no se creaba en ningun lado, por lo que
#     el validador nunca revisaba combinaciones y aprobaba todo. Ahora el
#     catalogo se carga desde la BD o desde data/maestros/flexfield_combinaciones.csv
#     y, si no existe, el ETL se detiene (exigir_catalogo) o deja una
#     ADVERTENCIA visible en cada documento (nunca aprueba "a ciegas").
#
#   FIX 2 - Todas las lineas quedaban en ADVERTENCIA "Fecha Factura vacia".
#     Las lineas no tienen fecha de factura; esa regla ahora solo aplica a la
#     cabecera.
#
#   FIX 3 - Comparacion de segmentos como texto ('01' != 1).
#     Si el catalogo venia de una columna numerica, ninguna combinacion
#     coincidia y todo quedaba en ERROR. Ahora los segmentos se normalizan
#     (sin ceros a la izquierda) antes de comparar.
#
#   FIX 4 - El valor '0' se trataba como vacio. Ahora solo se considera vacio
#     lo que realmente esta vacio (None, '', nan).
#
#   FIX 5 - Un ERROR en una linea no afectaba a su documento. Ahora el estado
#     de la cabecera considera el de todas sus lineas, y el ETL no envia al
#     ERP ningun documento en estado ERROR (ver documentos_enviables()).
#
#   NUEVAS REGLAS:
#     - RUT del proveedor con digito verificador (modulo 11)
#     - Fechas inexistentes (ej: 31/02/2026) o futuras
#     - Importe numerico y mayor a cero
#     - Cuadratura: importe de cabecera = suma de sus lineas
#     - Documento sin lineas, lineas sin documento (huerfanas)
#     - Documentos duplicados en el mismo archivo
#     - Divisa no permitida, descripcion vacia
#     - Combinacion contable no vigente (vencida)
#
# Estados posibles por fila:
#   VALIDO      -> se envia al ERP
#   ADVERTENCIA -> se envia al ERP, pero queda marcado para revision
#   ERROR       -> NO se envia al ERP
# =============================================================================

import logging
import math
from datetime import datetime

import pandas as pd

logger = logging.getLogger(__name__)

ERROR = 'ERROR'
ADVERTENCIA = 'ADVERTENCIA'
VALIDO = 'VALIDO'

_NULOS = ('', 'nan', 'none', 'nat', 'null')


# =============================================================================
# HELPERS
# =============================================================================

def _vacio(valor):
    """True solo si el valor esta realmente vacio. '0' NO es vacio (FIX 4)."""
    if valor is None:
        return True
    if isinstance(valor, float) and math.isnan(valor):
        return True
    return str(valor).strip().lower() in _NULOS


def _valor(row, *claves):
    """Primer valor no vacio entre varias columnas posibles (interna o ERP)."""
    for clave in claves:
        v = row.get(clave)
        if not _vacio(v):
            return str(v).strip()
    return ''


def normalizar_segmento(valor):
    """
    FIX 3: normaliza un segmento contable para comparar.
    '01' -> '1', 1 -> '1', '00' -> '0', ' 4301 ' -> '4301', 'r1103' -> 'R1103'
    """
    if _vacio(valor):
        return ''
    s = str(valor).strip()
    if s.endswith('.0') and s[:-2].isdigit():   # 1.0 venido de una columna float
        s = s[:-2]
    if s.isdigit():
        return s.lstrip('0') or '0'
    return s.upper()


def clave_combinacion(seg1, seg2, seg3):
    return (normalizar_segmento(seg1), normalizar_segmento(seg2), normalizar_segmento(seg3))


def rut_valido(rut):
    """Valida un RUT chileno (formato 12345678-9 o 12.345.678-K) con modulo 11."""
    if _vacio(rut):
        return False
    limpio = str(rut).replace('.', '').replace(' ', '').upper()
    if '-' not in limpio:
        return False
    cuerpo, dv = limpio.rsplit('-', 1)
    if not cuerpo.isdigit() or len(dv) != 1 or not (1 <= len(cuerpo) <= 8):
        return False
    suma, factor = 0, 2
    for digito in reversed(cuerpo):
        suma += int(digito) * factor
        factor = 2 if factor == 7 else factor + 1
    resto = 11 - (suma % 11)
    esperado = '0' if resto == 11 else 'K' if resto == 10 else str(resto)
    return dv == esperado


def parse_fecha(valor):
    """Devuelve datetime o None. Rechaza fechas inexistentes como 31/02/2026."""
    if _vacio(valor):
        return None
    s = str(valor).strip()[:10]
    for formato in ('%d/%m/%Y', '%Y-%m-%d', '%d-%m-%Y'):
        try:
            return datetime.strptime(s, formato)
        except ValueError:
            continue
    return None


def parse_monto(valor):
    """'15000' -> 15000.0 ; '1500,50' -> 1500.5 ; '1.500,50' -> 1500.5 ; 'abc' -> None"""
    if _vacio(valor):
        return None
    s = str(valor).strip().replace('$', '').replace(' ', '')
    if ',' in s:
        s = s.replace('.', '').replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None


# =============================================================================
# CATALOGO DE COMBINACIONES CONTABLES
# Diccionario {(seg1, seg2, seg3) normalizados: vigente(bool)}
# =============================================================================

def cargar_combinaciones_csv(ruta):
    """Lee el catalogo maestro (seg1_compania;seg2_cuenta;seg3_ceco;descripcion;vigente)."""
    try:
        df = pd.read_csv(ruta, sep=';', dtype=str, keep_default_na=False, encoding='utf-8-sig')
    except FileNotFoundError:
        logger.warning(f'Catalogo de combinaciones no encontrado: {ruta}')
        return None
    catalogo = {}
    for _, r in df.iterrows():
        vigente = str(r.get('vigente', 'S')).strip().upper() not in ('N', 'NO', '0', 'FALSE')
        catalogo[clave_combinacion(r['seg1_compania'], r['seg2_cuenta'], r['seg3_ceco'])] = vigente
    logger.info(f'Catalogo de combinaciones (CSV) cargado: {len(catalogo)} combinaciones.')
    return catalogo


def _cargar_combinaciones(conn):
    """
    Carga flexfield_combinaciones desde la BD. Retorna dict o None si no existe.
    Usa una sola consulta (SELECT *) y lee las columnas por nombre; la columna
    'vigente' es opcional.
    """
    if conn is None:
        return None
    try:
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM flexfield_combinaciones')
        columnas = [d[0].lower() for d in cursor.description]
        filas = cursor.fetchall()
    except Exception as e:
        logger.warning(f'No se pudo cargar flexfield_combinaciones desde la BD: {e}')
        try:
            conn.rollback()   # PostgreSQL deja la transaccion abortada tras un error
        except Exception:
            pass
        return None
    i1, i2, i3 = (columnas.index(c) for c in ('seg1_compania', 'seg2_cuenta', 'seg3_ceco'))
    iv = columnas.index('vigente') if 'vigente' in columnas else None
    catalogo = {}
    for f in filas:
        vigente = True if iv is None else str(f[iv]).strip().upper() not in ('N', 'NO', '0', 'FALSE')
        catalogo[clave_combinacion(f[i1], f[i2], f[i3])] = vigente
    logger.info(f'Tabla flexfield_combinaciones cargada: {len(catalogo)} combinaciones.')
    return catalogo


def _revisar_combinacion(catalogo, seg1, seg2, seg3):
    """Retorna None si la combinacion es valida, o el texto del error."""
    clave = clave_combinacion(seg1, seg2, seg3)
    texto = f'{seg1}.{seg2}.{seg3}'
    if clave not in catalogo:
        return f'Combinacion contable {texto} no existe en el catalogo'
    if not catalogo[clave]:
        return f'Combinacion contable {texto} esta vencida (no vigente)'
    return None


# =============================================================================
# FUNCION PRINCIPAL
# =============================================================================

def validar_csv(df_cab, df_lin, conn=None, combinaciones=None, tolerancia=1,
                divisas_permitidas=None, exigir_catalogo=False, hoy=None):
    """
    Valida cabecera y lineas.

    Parametros:
        df_cab, df_lin : DataFrames con nombres internos del ETL
        conn           : conexion a BD con tabla flexfield_combinaciones (opcional)
        combinaciones  : catalogo ya cargado (dict); tiene prioridad sobre conn
        tolerancia     : diferencia maxima permitida en la cuadratura
        exigir_catalogo: si True y no hay catalogo, lanza RuntimeError

    Retorna:
        (df_cab_val, df_lin_val, resumen)
        Ambos DataFrames traen las columnas estado_flexfield,
        advertencia_flexfield y _mensajes (lista de (nivel, texto)).
        df_cab_val viene sin documentos duplicados.
    """
    logger.info('=== Iniciando validacion de documentos ===')
    hoy = hoy or datetime.now()
    divisas = {d.upper() for d in (divisas_permitidas or ['CLP', 'USD', 'EUR', 'UF'])}

    catalogo = combinaciones if combinaciones is not None else _cargar_combinaciones(conn)
    if catalogo is None:
        if exigir_catalogo:
            raise RuntimeError(
                'No hay catalogo de combinaciones contables (flexfield_combinaciones). '
                'Sin catalogo no es posible validar los documentos.'
            )
        logger.warning('Validando SIN catalogo de combinaciones: se marcaran advertencias.')

    df_cab = (df_cab if df_cab is not None else pd.DataFrame()).copy().reset_index(drop=True)
    df_lin = (df_lin if df_lin is not None else pd.DataFrame()).copy().reset_index(drop=True)

    col_nro_cab = 'nro_factura' if 'nro_factura' in df_cab.columns else 'Nro Factura'
    col_nro_lin = 'nro_factura' if 'nro_factura' in df_lin.columns else 'Nro Factura'

    nros_cab = set(df_cab[col_nro_cab].astype(str).str.strip()) if len(df_cab) else set()
    rut_por_doc = {}
    if len(df_cab):
        for _, r in df_cab.iterrows():
            rut_por_doc.setdefault(str(r[col_nro_cab]).strip(), _valor(r, 'nro_proveedor', 'Nro Proveedor'))

    # ── 1. Lineas ────────────────────────────────────────────────────────────
    lin_estados, lin_mensajes = [], []
    suma_por_doc, lineas_por_doc, mensajes_lineas_por_doc = {}, {}, {}

    for _, row in df_lin.iterrows():
        nro = _valor(row, 'nro_factura', 'Nro Factura')
        mensajes = _validar_linea(row, catalogo, nro in nros_cab, rut_por_doc.get(nro, ''))
        lin_mensajes.append(mensajes)
        lin_estados.append(_estado(mensajes))

        monto = parse_monto(_valor(row, 'monto_linea', 'Monto Linea'))
        suma_por_doc[nro] = suma_por_doc.get(nro, 0.0) + (monto or 0.0)
        lineas_por_doc[nro] = lineas_por_doc.get(nro, 0) + 1
        nro_linea = _valor(row, 'nro_linea', 'Nro. Linea') or '?'
        for nivel, texto in mensajes:
            mensajes_lineas_por_doc.setdefault(nro, []).append((nivel, f'Linea {nro_linea}: {texto}'))

    df_lin['_mensajes'] = pd.Series(lin_mensajes, index=df_lin.index, dtype=object) if len(df_lin) else []
    df_lin['estado_flexfield'] = lin_estados
    df_lin['advertencia_flexfield'] = [' | '.join(t for _, t in m) for m in lin_mensajes]

    # ── 2. Cabeceras ─────────────────────────────────────────────────────────
    cab_estados, cab_mensajes = [], []
    repeticiones = df_cab[col_nro_cab].astype(str).str.strip().value_counts().to_dict() if len(df_cab) else {}

    for _, row in df_cab.iterrows():
        nro = _valor(row, 'nro_factura', 'Nro Factura')
        mensajes = _validar_cabecera(row, catalogo, divisas, hoy)

        if repeticiones.get(nro, 0) > 1:
            mensajes.append((ERROR, f'Documento duplicado en el archivo ({repeticiones[nro]} veces)'))

        n_lineas = lineas_por_doc.get(nro, 0)
        if n_lineas == 0:
            mensajes.append((ERROR, 'Documento sin lineas de detalle'))
        else:
            importe = parse_monto(_valor(row, 'importe_factura', 'Importe Factura'))
            suma = suma_por_doc.get(nro, 0.0)
            if importe is not None and abs(importe - suma) > tolerancia:
                mensajes.append((ERROR,
                    f'Importe de cabecera ({_fmt(importe)}) no cuadra con la suma '
                    f'de sus {n_lineas} lineas ({_fmt(suma)})'))

        mensajes.extend(mensajes_lineas_por_doc.get(nro, []))
        cab_mensajes.append(mensajes)
        cab_estados.append(_estado(mensajes))

    df_cab['_mensajes'] = pd.Series(cab_mensajes, index=df_cab.index, dtype=object) if len(df_cab) else []
    df_cab['estado_flexfield'] = cab_estados
    df_cab['advertencia_flexfield'] = [' | '.join(t for _, t in m) for m in cab_mensajes]

    # Documentos duplicados: se conserva solo la primera aparicion (en ERROR).
    if len(df_cab):
        df_cab = df_cab.drop_duplicates(subset=[col_nro_cab], keep='first').reset_index(drop=True)

    resumen = _resumen(df_cab, df_lin)
    logger.info(
        f'=== Validacion completa: '
        f'Cab[V:{resumen["cab_validas"]} A:{resumen["cab_advertencias"]} E:{resumen["cab_errores"]}] '
        f'Lin[V:{resumen["lin_validas"]} A:{resumen["lin_advertencias"]} E:{resumen["lin_errores"]}] ==='
    )
    return df_cab, df_lin, resumen


# =============================================================================
# REGLAS
# =============================================================================

def _validar_cabecera(row, catalogo, divisas, hoy):
    m = []

    if not _valor(row, 'nro_factura', 'Nro Factura'):
        m.append((ERROR, 'Numero de documento vacio'))

    rut = _valor(row, 'nro_proveedor', 'Nro Proveedor')
    if not rut:
        m.append((ERROR, 'RUT del proveedor vacio'))
    elif not rut_valido(rut):
        m.append((ERROR, f'RUT del proveedor invalido ({rut}): digito verificador no corresponde'))

    if not _valor(row, 'nombre_proveedor', 'Nombre Proveedor'):
        m.append((ADVERTENCIA, 'Nombre del proveedor vacio'))

    texto_fecha = _valor(row, 'fecha_factura', 'Fecha Factura')
    fecha = parse_fecha(texto_fecha)
    if not texto_fecha:
        m.append((ERROR, 'Fecha de factura vacia'))
    elif fecha is None:
        m.append((ERROR, f'Fecha de factura invalida ({texto_fecha})'))
    elif fecha.date() > hoy.date():
        m.append((ADVERTENCIA, f'Fecha de factura futura ({texto_fecha})'))

    texto_contable = _valor(row, 'fecha_contable', 'Fecha Contable')
    if texto_contable and parse_fecha(texto_contable) is None:
        m.append((ERROR, f'Fecha contable invalida ({texto_contable})'))

    texto_importe = _valor(row, 'importe_factura', 'Importe Factura')
    importe = parse_monto(texto_importe)
    if importe is None:
        m.append((ERROR, f'Importe de factura no numerico ({texto_importe or "vacio"})'))
    elif importe <= 0:
        m.append((ERROR, f'Importe de factura debe ser mayor a cero ({texto_importe})'))

    divisa = _valor(row, 'div_factura', 'Div Factura').upper()
    if divisa and divisa not in divisas:
        m.append((ADVERTENCIA, f'Divisa no habitual ({divisa})'))

    if not _valor(row, 'descripcion', 'Descripción', 'Descripcion'):
        m.append((ADVERTENCIA, 'Descripcion vacia'))

    seg1 = _valor(row, 'seg1_compania', 'Cuenta Pasivo - Segment1 Compañía', 'Cuenta Pasivo - Segment1 Compania')
    seg2 = _valor(row, 'seg2_cuenta', 'Cuenta Pasivo - Segment2 Cuenta')
    seg3 = _valor(row, 'seg3_ceco', 'Cuenta Pasivo - Segment3 Centro de Costo') or '00'
    if not seg1:
        m.append((ERROR, 'Segmento 1 (Compania) vacio'))
    if not seg2:
        m.append((ERROR, 'Segmento 2 (Cuenta pasivo) vacio'))
    if seg1 and seg2:
        m.extend(_mensaje_combinacion(catalogo, seg1, seg2, seg3))
    return m


def _validar_linea(row, catalogo, cabecera_existe, rut_cabecera):
    m = []
    if not cabecera_existe:
        m.append((ERROR, 'Linea sin documento de cabecera (huerfana)'))

    texto_monto = _valor(row, 'monto_linea', 'Monto Linea')
    monto = parse_monto(texto_monto)
    if monto is None:
        m.append((ERROR, f'Monto de linea no numerico ({texto_monto or "vacio"})'))
    elif monto == 0:
        m.append((ERROR, 'Monto de linea en cero'))
    elif monto < 0:
        m.append((ADVERTENCIA, f'Monto de linea negativo ({texto_monto})'))

    if not _valor(row, 'descripcion', 'Descripcion', 'Descripción'):
        m.append((ADVERTENCIA, 'Descripcion de linea vacia'))

    rut = _valor(row, 'nro_proveedor', 'Nro Proveedor')
    if rut and rut_cabecera and rut != rut_cabecera:
        m.append((ADVERTENCIA, f'RUT de la linea ({rut}) distinto al de la cabecera ({rut_cabecera})'))

    seg1 = _valor(row, 'seg1_compania', 'Cuenta Distribucion -Segment1 Compañía', 'Cuenta Distribucion -Segment1 Compania')
    seg2 = _valor(row, 'seg2_cuenta', 'Cuenta Distribucion - Segment2 Cuenta')
    seg3 = _valor(row, 'seg3_ceco', 'Cuenta Distribucion - Segment3 Centro de Costo')
    faltantes = [n for n, v in (('1 (Compania)', seg1), ('2 (Cuenta)', seg2), ('3 (Centro de costo)', seg3)) if not v]
    for nombre in faltantes:
        m.append((ERROR, f'Segmento {nombre} vacio'))
    if not faltantes:
        m.extend(_mensaje_combinacion(catalogo, seg1, seg2, seg3))
    return m


def _mensaje_combinacion(catalogo, seg1, seg2, seg3):
    if catalogo is None:
        return [(ADVERTENCIA, f'Combinacion {seg1}.{seg2}.{seg3} no verificada (catalogo no disponible)')]
    error = _revisar_combinacion(catalogo, seg1, seg2, seg3)
    return [(ERROR, error)] if error else []


def _estado(mensajes):
    niveles = {nivel for nivel, _ in mensajes}
    if ERROR in niveles:
        return ERROR
    if ADVERTENCIA in niveles:
        return ADVERTENCIA
    return VALIDO


def _fmt(n):
    return f'{n:,.0f}'.replace(',', '.') if float(n).is_integer() else f'{n:,.2f}'


def _resumen(df_cab, df_lin):
    def contar(df, estado):
        return int((df['estado_flexfield'] == estado).sum()) if len(df) else 0
    return {
        'cab_validas': contar(df_cab, VALIDO),
        'cab_advertencias': contar(df_cab, ADVERTENCIA),
        'cab_errores': contar(df_cab, ERROR),
        'lin_validas': contar(df_lin, VALIDO),
        'lin_advertencias': contar(df_lin, ADVERTENCIA),
        'lin_errores': contar(df_lin, ERROR),
    }


# =============================================================================
# UTILIDADES PARA EL ETL
# =============================================================================

def documentos_enviables(df_cab_val, df_lin_val):
    """
    FIX 5: separa lo que se puede enviar al ERP (VALIDO o ADVERTENCIA) de lo
    que queda retenido (ERROR). Las lineas siguen a su documento.
    Retorna (df_cab_ok, df_lin_ok, nros_rechazados).
    """
    if len(df_cab_val) == 0:
        return df_cab_val, df_lin_val.iloc[0:0], set()
    col = 'nro_factura' if 'nro_factura' in df_cab_val.columns else 'Nro Factura'
    ok = df_cab_val['estado_flexfield'] != ERROR
    nros_ok = set(df_cab_val.loc[ok, col].astype(str))
    nros_rechazados = set(df_cab_val.loc[~ok, col].astype(str))
    col_lin = 'nro_factura' if 'nro_factura' in df_lin_val.columns else 'Nro Factura'
    df_lin_ok = df_lin_val[df_lin_val[col_lin].astype(str).isin(nros_ok)] if len(df_lin_val) else df_lin_val
    return df_cab_val[ok], df_lin_ok, nros_rechazados


def detalle_mensajes(df_cab_val, df_lin_val):
    """
    Lista plana de todos los hallazgos, para el CSV de errores y el panel.
    Cada elemento: {nro_factura, nro_linea, nivel, detalle}
    """
    filas = []
    for _, r in df_cab_val.iterrows():
        nro = _valor(r, 'nro_factura', 'Nro Factura')
        for nivel, texto in (r.get('_mensajes') or []):
            if texto.startswith('Linea '):
                continue   # las de linea se agregan abajo con su numero
            filas.append({'nro_factura': nro, 'nro_linea': '', 'nivel': nivel, 'detalle': texto})
    for _, r in df_lin_val.iterrows():
        nro = _valor(r, 'nro_factura', 'Nro Factura')
        lin = _valor(r, 'nro_linea', 'Nro. Linea')
        for nivel, texto in (r.get('_mensajes') or []):
            filas.append({'nro_factura': nro, 'nro_linea': lin, 'nivel': nivel, 'detalle': texto})
    return filas
