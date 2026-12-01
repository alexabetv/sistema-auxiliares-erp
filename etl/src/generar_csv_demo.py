# coding: utf-8
# =============================================================================
# generar_csv_demo.py - Genera archivos de entrada FICTICIOS para la demo
#
# Reemplaza a los CSV que venian de la API de RindeGastos (con datos de TVN).
# Produce exactamente el mismo formato que rinde_gastos.generar_csvs_desde_api():
#   data/demo/cabecera.csv   (37 columnas, separador ;)
#   data/demo/lineas.csv     (22 columnas, separador ;)
#   data/maestros/flexfield_combinaciones.csv  (catalogo de cuentas validas)
#
# Todos los nombres, RUT y montos son inventados. La generacion es
# determinista (semilla fija): siempre produce los mismos archivos, asi los
# resultados de la demo son reproducibles.
#
# La mayoria de los documentos son correctos, pero se "siembran" a proposito
# casos con errores y advertencias para demostrar cada regla del validador
# (ver CASOS_SEMBRADOS al final de este archivo).
#
# Uso:  python src/generar_csv_demo.py
# =============================================================================
import os
import random
import sys
from datetime import date, timedelta

import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from config_etl import ruta  # noqa: E402

SEMILLA = 2026
FECHA_BASE = date(2026, 10, 1)

COLS_CAB = [
    'nro_factura', 'tipo_documento', 'desc_tipo_documento', 'fecha_factura', 'fecha_contable',
    'nro_proveedor', 'nombre_proveedor', 'importe_factura', 'div_factura', 'descripcion',
    'nro_anticipo', 'monto_anticipo', 'nro_oc', 'attribute_category', 'attribute1', 'attribute2',
    'attribute3', 'attribute4', 'attribute5', 'attribute15', 'sucursal', 'codigo_impuesto',
    'monto_impuesto', 'terminos_pago', 'grupo_pago', 'origen', 'unidad_operativa',
    'seg1_compania', 'seg2_cuenta', 'seg3_ceco', 'seg6_temporadas', 'seg7_futuro1',
    'seg8_futuro2', 'seg9_futuro3', 'seg10_analitico', 'seg4_programas', 'seg5_proyectos',
]
COLS_LIN = [
    'nro_factura', 'nro_proveedor', 'nro_linea', 'tipo_linea', 'monto_linea', 'div_factura',
    'fecha_contable', 'descripcion', 'cantidad_facturada', 'precio_unitario',
    'seg1_compania', 'seg2_cuenta', 'seg3_ceco', 'seg4_programas', 'seg5_proyectos',
    'seg6_temporadas', 'seg7_futuro1', 'seg8_futuro2', 'seg9_futuro3', 'seg10_analitico',
    'attribute_category_lin', 'attribute1_lin',
]

# Personas ficticias (rendidores de gastos)
NOMBRES = [
    'Camila Rojas Fuentes', 'Matias Soto Herrera', 'Valentina Diaz Morales',
    'Benjamin Castro Pino', 'Alexabet Villasmil', 'Joaquin Vera Salinas',
    'Antonia Munoz Bravo', 'Tomas Araya Contreras', 'Isidora Pena Valdes',
    'Diego Navarro Toledo', 'Javiera Sepulveda Rios', 'Lucas Fuentealba Ortiz',
]

COMPANIA = '01'
CUENTA_PASIVO = '210171010'
CUENTA_IVA = '110221020'
CUENTA_GENERICA = '110225050'   # la usa rinde_gastos.py para SOL y gastos sin categoria
CUENTAS_GASTO = {
    '610110010': ['Pasaje bus', 'Peaje ruta 5', 'Estacionamiento', 'Combustible vehiculo'],
    '610120020': ['Almuerzo equipo de prensa', 'Colacion turno noche', 'Cena de produccion'],
    '610130030': ['Taxi a locacion', 'Traslado aeropuerto', 'Uber a estudio'],
    '610140040': ['Pilas para microfonos', 'Cables HDMI', 'Cinta gaffer', 'Material de oficina'],
}
CECOS = ['4301', '4601', '5201', '9401']
CECOS_SIN_CUENTA_MATERIALES = {'9401'}   # combinacion que NO existe en el catalogo
# Centros de costo que solo existen en el catalogo (areas sin documentos demo
# generados al azar): 9501 = Gerencia de Proyectos. Van aparte para no cambiar
# la secuencia aleatoria de los documentos ni los casos sembrados.
CECOS_SOLO_CATALOGO = ['9501']
COMBINACION_VENCIDA = (COMPANIA, '610140040', '4301')


def rut_con_dv(cuerpo):
    suma, factor = 0, 2
    for d in reversed(str(cuerpo)):
        suma += int(d) * factor
        factor = 2 if factor == 7 else factor + 1
    resto = 11 - (suma % 11)
    dv = '0' if resto == 11 else 'K' if resto == 10 else str(resto)
    return f'{cuerpo}-{dv}'


def fmt_fecha(d):
    return d.strftime('%d/%m/%Y')


def generar_catalogo():
    filas = [{'seg1_compania': COMPANIA, 'seg2_cuenta': CUENTA_PASIVO, 'seg3_ceco': '00',
              'descripcion': 'Fondos por rendir - pasivo', 'vigente': 'S'}]
    for cuenta in list(CUENTAS_GASTO) + [CUENTA_IVA, CUENTA_GENERICA]:
        for ceco in CECOS + CECOS_SOLO_CATALOGO:
            if cuenta == '610140040' and ceco in CECOS_SIN_CUENTA_MATERIALES:
                continue
            vigente = 'N' if (COMPANIA, cuenta, ceco) == COMBINACION_VENCIDA else 'S'
            filas.append({'seg1_compania': COMPANIA, 'seg2_cuenta': cuenta, 'seg3_ceco': ceco,
                          'descripcion': f'Cuenta {cuenta} / CeCo {ceco}', 'vigente': vigente})
    return pd.DataFrame(filas)


def _cabecera(nro, tipo, fecha, rut, nombre, importe, descripcion, anticipo=''):
    contable = fecha + timedelta(days=7)
    return {
        'nro_factura': nro,
        'tipo_documento': 'EXPENSE REPORT' if tipo == 'ER' else 'PREPAYMENT',
        'desc_tipo_documento': 'Rendicion de Gastos' if tipo == 'ER' else 'Solicitud de Fondos',
        'fecha_factura': fmt_fecha(fecha), 'fecha_contable': fmt_fecha(contable),
        'nro_proveedor': rut, 'nombre_proveedor': nombre,
        'importe_factura': str(importe), 'div_factura': 'CLP', 'descripcion': descripcion,
        'nro_anticipo': anticipo, 'monto_anticipo': str(importe) if anticipo else '', 'nro_oc': anticipo,
        'attribute_category': '', 'attribute1': '', 'attribute2': '', 'attribute3': '',
        'attribute4': '', 'attribute5': '', 'attribute15': '',
        'sucursal': 'OFICINA DEMO', 'codigo_impuesto': 'EXENTO', 'monto_impuesto': '0',
        'terminos_pago': 'AL CONTADO CONTRA ENTREGA', 'grupo_pago': 'FONDOS POR RENDIR',
        'origen': 'RINDEGASTOS', 'unidad_operativa': 'DEMO UO',
        'seg1_compania': COMPANIA, 'seg2_cuenta': CUENTA_PASIVO, 'seg3_ceco': '00',
        'seg6_temporadas': '2026', 'seg7_futuro1': '0000', 'seg8_futuro2': '0000',
        'seg9_futuro3': '0000', 'seg10_analitico': '0000', 'seg4_programas': '00000',
        'seg5_proyectos': '00000',
    }


def _linea(nro, rut, n, monto, fecha, descripcion, cuenta, ceco):
    return {
        'nro_factura': nro, 'nro_proveedor': rut, 'nro_linea': str(n), 'tipo_linea': 'ITEM',
        'monto_linea': str(monto), 'div_factura': 'CLP', 'fecha_contable': fmt_fecha(fecha),
        'descripcion': descripcion, 'cantidad_facturada': '1', 'precio_unitario': str(monto),
        'seg1_compania': COMPANIA, 'seg2_cuenta': cuenta, 'seg3_ceco': ceco,
        'seg4_programas': '00000', 'seg5_proyectos': '00000', 'seg6_temporadas': '2026',
        'seg7_futuro1': '0000', 'seg8_futuro2': '0000', 'seg9_futuro3': '0000',
        'seg10_analitico': '0000', 'attribute_category_lin': '', 'attribute1_lin': '',
    }


def generar_documentos(rnd, cantidad_er=32, cantidad_sol=8):
    personas = [(rut_con_dv(rnd.randint(8_000_000, 21_999_999)), n) for n in NOMBRES]
    cabeceras, lineas = [], []

    for i in range(cantidad_er):
        nro = f'REND-{1001 + i}'
        rut, nombre = rnd.choice(personas)
        fecha = FECHA_BASE + timedelta(days=rnd.randint(0, 30))
        ceco = rnd.choice(CECOS[:3])
        total, n = 0, 0
        for _ in range(rnd.randint(2, 5)):
            n += 1
            cuenta = rnd.choice(list(CUENTAS_GASTO))
            if (COMPANIA, cuenta, ceco) == COMBINACION_VENCIDA:
                cuenta = '610110010'
            desc = rnd.choice(CUENTAS_GASTO[cuenta])
            monto = rnd.randrange(2_000, 60_000, 10)
            if rnd.random() < 0.3:   # gasto con IVA: linea neta + linea de IVA separada
                neto = round(monto / 1.19)
                iva = monto - neto
                lineas.append(_linea(nro, rut, n, neto, fecha, desc, cuenta, ceco))
                n += 1
                lineas.append(_linea(nro, rut, n, iva, fecha, f'[IVA] {desc}', CUENTA_IVA, ceco))
            else:
                lineas.append(_linea(nro, rut, n, monto, fecha, desc, cuenta, ceco))
            total += monto
        cabeceras.append(_cabecera(nro, 'ER', fecha, rut, nombre, total,
                                   f'Rendicion de gastos {fecha.strftime("%m/%Y")} - {nombre.split()[0]}',
                                   anticipo=f'SOL-{5001 + i % cantidad_sol}'))

    for i in range(cantidad_sol):
        nro = f'SOL-{5001 + i}'
        rut, nombre = rnd.choice(personas)
        fecha = FECHA_BASE + timedelta(days=rnd.randint(0, 30))
        monto = rnd.randrange(50_000, 400_000, 1000)
        cabeceras.append(_cabecera(nro, 'SOL', fecha, rut, nombre, monto,
                                   f'Solicitud de fondos para cobertura en terreno - {nombre.split()[0]}'))
        lineas.append(_linea(nro, rut, 1, monto, fecha, 'Fondo por rendir cobertura en terreno',
                             '610110010', rnd.choice(CECOS[:3])))
    return cabeceras, lineas


def sembrar_casos(cab, lin):
    """Modifica documentos puntuales para demostrar cada regla del validador."""
    por_nro = {c['nro_factura']: c for c in cab}

    def lineas_de(nro):
        return [l for l in lin if l['nro_factura'] == nro]

    # ERRORES
    por_nro['REND-1003']['nro_proveedor'] = por_nro['REND-1003']['nro_proveedor'][:-1] + (
        '0' if por_nro['REND-1003']['nro_proveedor'][-1] != '0' else '1')        # DV incorrecto
    for l in lineas_de('REND-1003'):
        l['nro_proveedor'] = por_nro['REND-1003']['nro_proveedor']

    por_nro['REND-1006']['nro_proveedor'] = ''                                      # RUT vacio
    for l in lineas_de('REND-1006'):
        l['nro_proveedor'] = ''

    lineas_de('REND-1009')[0]['seg3_ceco'] = '9999'                               # combinacion inexistente

    l = lineas_de('REND-1012')[0]                                                 # combinacion vencida
    l['seg2_cuenta'], l['seg3_ceco'] = COMBINACION_VENCIDA[1], COMBINACION_VENCIDA[2]

    importe = int(por_nro['REND-1015']['importe_factura'])                        # no cuadra
    por_nro['REND-1015']['importe_factura'] = str(importe + 15_000)

    por_nro['REND-1018']['fecha_factura'] = '31/02/2026'                          # fecha inexistente

    lin[:] = [x for x in lin if x['nro_factura'] != 'REND-1021']                  # sin lineas

    cab.append(dict(por_nro['REND-1024']))                                        # duplicado

    l = lineas_de('REND-1027')[-1]                                                # monto en cero
    importe = int(por_nro['REND-1027']['importe_factura']) - int(l['monto_linea'])
    por_nro['REND-1027']['importe_factura'] = str(importe)
    l['monto_linea'] = l['precio_unitario'] = '0'

    lineas_de('REND-1030')[0]['seg2_cuenta'] = ''                                 # segmento vacio

    huerfana = dict(lineas_de('REND-1001')[0])                                    # linea huerfana
    huerfana['nro_factura'], huerfana['nro_linea'] = 'REND-0999', '1'
    lin.append(huerfana)

    # ADVERTENCIAS (se envian al ERP pero quedan "Pendientes" de revision)
    por_nro['REND-1004']['descripcion'] = ''
    por_nro['REND-1007']['fecha_factura'] = '15/12/2027'
    lineas_de('SOL-5002')[0]['descripcion'] = ''


CASOS_SEMBRADOS = """
Documento   Resultado esperado  Regla demostrada
REND-1003   RECHAZADO           RUT con digito verificador incorrecto
REND-1006   RECHAZADO           RUT del proveedor vacio
REND-1009   RECHAZADO           Combinacion contable inexistente (CeCo 9999)
REND-1012   RECHAZADO           Combinacion contable vencida (no vigente)
REND-1015   RECHAZADO           Importe de cabecera no cuadra con la suma de lineas
REND-1018   RECHAZADO           Fecha de factura inexistente (31/02/2026)
REND-1021   RECHAZADO           Documento sin lineas de detalle
REND-1024   RECHAZADO           Documento duplicado en el archivo
REND-1027   RECHAZADO           Linea con monto en cero
REND-1030   RECHAZADO           Segmento contable (cuenta) vacio en una linea
REND-0999   (solo en errores)   Linea huerfana: no existe su cabecera
REND-1004   PENDIENTE           Descripcion vacia (advertencia)
REND-1007   PENDIENTE           Fecha de factura futura (advertencia)
SOL-5002    PENDIENTE           Descripcion de linea vacia (advertencia)
Resto       APROBADO            Pasa todas las reglas
"""


def main():
    rnd = random.Random(SEMILLA)
    cab, lin = generar_documentos(rnd)
    sembrar_casos(cab, lin)

    for clave, filas, columnas in (('demo_cabecera', cab, COLS_CAB), ('demo_lineas', lin, COLS_LIN)):
        os.makedirs(os.path.dirname(ruta(clave)), exist_ok=True)
        pd.DataFrame(filas, columns=columnas).to_csv(ruta(clave), sep=';', index=False, encoding='utf-8-sig')

    catalogo = generar_catalogo()
    os.makedirs(os.path.dirname(ruta('catalogo_combinaciones')), exist_ok=True)
    catalogo.to_csv(ruta('catalogo_combinaciones'), sep=';', index=False, encoding='utf-8-sig')

    print(f'Generados {len(cab)} documentos y {len(lin)} lineas ficticias en data/demo/')
    print(f'Catalogo: {len(catalogo)} combinaciones contables en data/maestros/')
    print(CASOS_SEMBRADOS)


if __name__ == '__main__':
    main()
