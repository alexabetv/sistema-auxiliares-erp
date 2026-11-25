# coding: utf-8
# =============================================================================
# erp_simulado.py - Simula el servidor SFTP y el ERP destino (solo modo demo)
#
# En produccion el ETL sube los CSV a la carpeta in/ de un servidor SFTP, el
# ERP los procesa y deja un archivo .out con el resultado en la carpeta out/.
# Como ya no hay acceso a esos sistemas, este modulo reproduce ese mismo
# intercambio de archivos en una carpeta local:
#
#   data/sftp_simulado/in/   <- el ETL "sube" aqui los CSV (igual que por SFTP)
#   data/sftp_simulado/out/  <- el ERP simulado deja aqui su respuesta .out
#
# El archivo .out se lee despues con el MISMO procesador que se usa en
# produccion (procesador_out_erp), por lo que esa parte del flujo tambien
# queda demostrada.
#
# Importante para la defensa: el ERP simulado NO vuelve a validar. Contabiliza
# todo lo que recibe, porque el ETL ya retuvo los documentos con errores.
# =============================================================================
import logging
import os
import shutil
from datetime import datetime

import pandas as pd

logger = logging.getLogger(__name__)


def transferir(ruta_cabecera, ruta_lineas, carpeta_sftp):
    """Equivalente local de subir_csv_sftp(): limpia in/ y copia los CSV con prefijo de fecha."""
    carpeta_in = os.path.join(carpeta_sftp, 'in')
    os.makedirs(carpeta_in, exist_ok=True)
    for nombre in os.listdir(carpeta_in):
        if nombre.lower().endswith('.csv'):
            os.remove(os.path.join(carpeta_in, nombre))
    prefijo = datetime.now().strftime('%Y%m%d')
    destinos = (os.path.join(carpeta_in, f'{prefijo}_Cabecera.csv'),
                os.path.join(carpeta_in, f'{prefijo}_Lineas.csv'))
    shutil.copyfile(ruta_cabecera, destinos[0])
    shutil.copyfile(ruta_lineas, destinos[1])
    logger.info(f'SFTP simulado: archivos dejados en {carpeta_in}')
    return destinos


def procesar_en_erp(carpeta_sftp):
    """El ERP simulado lee la cabecera recibida y deja un .out con el resultado."""
    carpeta_in = os.path.join(carpeta_sftp, 'in')
    carpeta_out = os.path.join(carpeta_sftp, 'out')
    os.makedirs(carpeta_out, exist_ok=True)

    cabeceras = [n for n in os.listdir(carpeta_in) if n.endswith('_Cabecera.csv')] \
        if os.path.isdir(carpeta_in) else []
    if not cabeceras:
        logger.info('ERP simulado: no hay archivos para procesar.')
        return None

    df = pd.read_csv(os.path.join(carpeta_in, cabeceras[0]), sep=';', dtype=str,
                     encoding='utf-8-sig', keep_default_na=False)
    nombre_out = f'{datetime.now().strftime("%Y%m%d_%H%M%S")}_respuesta.out'
    ruta_out = os.path.join(carpeta_out, nombre_out)
    with open(ruta_out, 'w', encoding='utf-8') as f:
        f.write('nro_factura;estado;detalle\n')
        for nro in df['Nro Factura']:
            f.write(f'{nro};OK;Documento contabilizado en ERP\n')
    logger.info(f'ERP simulado: {len(df)} documentos contabilizados -> {nombre_out}')
    return carpeta_out
