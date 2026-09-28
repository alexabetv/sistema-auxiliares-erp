# coding: utf-8
# =============================================================================
# validador_flexfield.py  -  Validacion de segmentos contables Oracle
#
# Version: 1.2
# Autor: Alexabet Villasmil Reyes
#
# CAMBIOS v1.2 respecto a v1.1:
#
#   FIX 2 (CRITICO) - El validador no evaluaba las combinaciones correctamente:
#     El validador se llama ANTES del rename() en generar_csv_salida, por lo
#     que el DataFrame llega con nombres internos (seg1_compania, seg2_cuenta,
#     seg3_ceco) y NO con los nombres laaargos del ERP.
#
#     Ea diferencia de la v1.1, _validar_fila usaba _get() con los nombres largos del ERP como
#     argumentos secundarios (ej: 'Cuenta Distribucion - Segment2 Cuenta').
#     Esos nombres aún no existian en el DataFrame en ese punto del flujo,
#     así que _get() siempre retornaba '' para seg1, seg2 y seg3.
#     Consecuencia: la combinacion (seg1, seg2, seg3) nunca se buscaba en
#     flexfield_combinaciones y todas las filas pasaban como VALIDO sin
#     verdadero control.
#
#     Fix aplicado en _validar_fila:
#       - _get() ahora busca primero el nombre interno ('seg1_compania',
#         'seg2_cuenta', 'seg3_ceco') y luego el nombre ERP como fallback.
#       - Esto garantiza que la validacion funciona tanto cuando se llama
#         con el DataFrame interno (flujo normal del ETL) como si en el futuro
#         se llamara con datos ya renombrados.
#       - Misma corrección aplicada a nro_proveedor y fecha_factura.
# =============================================================================

import logging
import pandas as pd

logger = logging.getLogger(__name__)


# =============================================================================
# FUNCION PRINCIPAL
# =============================================================================
def validar_csv(df_cab, df_lin, conn):
    """
    Valida los segmentos contables de cabecera y lineas.

    Parametros:
        df_cab: DataFrame de cabecera (nombres internos del ETL)
        df_lin: DataFrame de lineas   (nombres internos del ETL)
        conn:   Conexion MySQL activa

    Retorna:
        (df_cab_val, df_lin_val, resumen)
    """
    logger.info('=== Iniciando validacion Flexfield ===')

    combinaciones_validas = _cargar_combinaciones(conn)

    df_cab_val = _validar_df(df_cab, combinaciones_validas, es_cabecera=True)
    df_lin_val = _validar_df(df_lin, combinaciones_validas, es_cabecera=False)

    resumen = {
        'cab_validas'      : int((df_cab_val['estado_flexfield'] == 'VALIDO').sum()),
        'cab_advertencias' : int((df_cab_val['estado_flexfield'] == 'ADVERTENCIA').sum()),
        'cab_errores'      : int((df_cab_val['estado_flexfield'] == 'ERROR').sum()),
        'lin_validas'      : int((df_lin_val['estado_flexfield'] == 'VALIDO').sum()),
        'lin_advertencias' : int((df_lin_val['estado_flexfield'] == 'ADVERTENCIA').sum()),
        'lin_errores'      : int((df_lin_val['estado_flexfield'] == 'ERROR').sum()),
    }

    logger.info(
        f'Validacion Cabecera: {resumen["cab_validas"]} validos, '
        f'{resumen["cab_advertencias"]} advertencias, '
        f'{resumen["cab_errores"]} errores de {len(df_cab_val)} filas totales.'
    )
    logger.info(
        f'Validacion Lineas: {resumen["lin_validas"]} validos, '
        f'{resumen["lin_advertencias"]} advertencias, '
        f'{resumen["lin_errores"]} errores de {len(df_lin_val)} filas totales.'
    )
    logger.info(
        f'=== Validacion completa: '
        f'Cab[V:{resumen["cab_validas"]} A:{resumen["cab_advertencias"]} E:{resumen["cab_errores"]}] '
        f'Lin[V:{resumen["lin_validas"]} A:{resumen["lin_advertencias"]} E:{resumen["lin_errores"]}] ==='
    )

    return df_cab_val, df_lin_val, resumen


# =============================================================================
# FUNCIONES INTERNAS
# =============================================================================

def _cargar_combinaciones(conn):
    """
    Carga flexfield_combinaciones desde MySQL.
    Retorna set de tuplas (seg1, seg2, seg3) o None si la tabla no existe
    (activa modo permisivo).
    """
    try:
        cursor = conn.cursor()
        cursor.execute(
            'SELECT seg1_compania, seg2_cuenta, seg3_ceco '
            'FROM flexfield_combinaciones'
        )
        filas = cursor.fetchall()
        combinaciones = {(str(r[0]), str(r[1]), str(r[2])) for r in filas}
        logger.info(f'Tabla flexfield_combinaciones cargada: {len(combinaciones)} combinaciones.')
        return combinaciones
    except Exception as e:
        logger.warning(
            f'No se pudo cargar tabla flexfield_combinaciones: {e}. '
            f'Validacion en modo permisivo.'
        )
        return None


def _validar_df(df, combinaciones, es_cabecera):
    """Aplica validaciones a cada fila y enriquece con estado_flexfield."""
    if df is None or len(df) == 0:
        df_vacio = df.copy() if df is not None else pd.DataFrame()
        df_vacio['estado_flexfield']      = 'VALIDO'
        df_vacio['advertencia_flexfield'] = ''
        return df_vacio

    df = df.copy()

    if 'estado_flexfield' not in df.columns:
        df['estado_flexfield'] = 'VALIDO'
    if 'advertencia_flexfield' not in df.columns:
        df['advertencia_flexfield'] = ''

    for idx, row in df.iterrows():
        estado, advertencias = _validar_fila(row, combinaciones, es_cabecera)
        df.at[idx, 'estado_flexfield']      = estado
        df.at[idx, 'advertencia_flexfield'] = ' | '.join(advertencias)

    return df


def _validar_fila(row, combinaciones, es_cabecera):
    """
    Valida una fila individual.

    FIX 2 v1.2: _get() ahora recibe primero los nombres INTERNOS del ETL
    (ej: 'seg1_compania') y luego los nombres ERP como fallback.
    Esto es necesario porque el validador se invoca sobre el DataFrame
    con nombres internos (antes del rename en generar_csv_salida).

    El orden de busqueda en _get() es: nombre-interno primero, ERP despues.
    Asi funciona correctamente sin importar el estado del DataFrame.
    """
    advertencias = []
    hay_error    = False

    # ── FIX 2: _get busca nombre interno PRIMERO, luego alias ERP ────────────
    def _get(*claves):
        """
        Retorna el primer valor no-vacio encontrado en la fila buscando
        las claves en el orden indicado. Retorna '' si ninguna tiene valor.
        """
        for c in claves:
            v = row.get(c)
            if v is not None and str(v).strip() not in ('', 'nan', 'None', '0', 'NaT'):
                return str(v).strip()
        return ''

    # ── Validacion 1: Nro Proveedor (RUT) ────────────────────────────────────
    # FIX 2: busca nombre interno 'nro_proveedor' primero
    rut = _get(
        'nro_proveedor',        # nombre interno ETL  ← FIX 2
        'Nro Proveedor',        # nombre ERP (fallback)
    )
    if not rut:
        advertencias.append('RUT/Nro Proveedor vacio - verificar empleado')

    # ── Validacion 2: Fecha Factura ───────────────────────────────────────────
    # FIX 2: busca nombre interno 'fecha_factura' primero
    fecha_fac = _get(
        'fecha_factura',        # nombre interno ETL  ← FIX 2
        'Fecha Factura',        # nombre ERP (fallback)
    )
    if not fecha_fac:
        advertencias.append('Fecha Factura vacia')

    # ── Validacion 3: Seg1 Compania ───────────────────────────────────────────
    # FIX 2: nombre interno 'seg1_compania' primero; los nombres ERP como fallback
    seg1 = _get(
        'seg1_compania',                              # interno ETL  ← FIX 2
        'Cuenta Pasivo - Segment1 Compañía',          # ERP cabecera
        'Cuenta Pasivo - Segment1 Compania',
        'Cuenta Distribucion -Segment1 Compañía',     # ERP lineas
        'Cuenta Distribucion -Segment1 Compania',
    )
    if not seg1:
        advertencias.append('Seg1 (Compania) vacio')
        hay_error = True

    # ── Validacion 4: Seg2 Cuenta ─────────────────────────────────────────────
    # FIX 2: nombre interno 'seg2_cuenta' primero
    seg2 = _get(
        'seg2_cuenta',                                # interno ETL  ← FIX 2
        'Cuenta Pasivo - Segment2 Cuenta',            # ERP cabecera
        'Cuenta Distribucion - Segment2 Cuenta',      # ERP lineas
    )
    if not seg2:
        advertencias.append('Seg2 (Cuenta) vacio')
        if es_cabecera:
            hay_error = True

    # ── Validacion 5: Combinacion seg1+seg2+seg3 ──────────────────────────────
    # FIX 2: nombre interno 'seg3_ceco' primero
    if combinaciones is not None and seg1 and seg2:
        seg3 = _get(
            'seg3_ceco',                                  # interno ETL  ← FIX 2
            'Cuenta Pasivo - Segment3 Centro de Costo',   # ERP cabecera
            'Cuenta Distribucion - Segment3 Centro de Costo',  # ERP lineas
        )
        clave = (seg1, seg2, seg3)
        if clave not in combinaciones:
            advertencias.append(
                f'Combinacion ({seg1}, {seg2}, {seg3}) '
                f'no encontrada en flexfield_combinaciones'
            )
            hay_error = True

    # ── Estado final ──────────────────────────────────────────────────────────
    if hay_error:
        estado = 'ERROR'
    elif advertencias:
        estado = 'ADVERTENCIA'
    else:
        estado = 'VALIDO'

    return estado, advertencias