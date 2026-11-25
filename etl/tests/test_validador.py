# coding: utf-8
# =============================================================================
# test_validador.py - Pruebas automaticas del validador y del flujo ETL demo
#
# Ejecutar desde la carpeta etl/:
#     python -m unittest discover -s tests -v
#
# Cada prueba documenta una regla de negocio o un error corregido en v2.0.
# =============================================================================
import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime
from types import SimpleNamespace

import pandas as pd

SRC = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src')
sys.path.insert(0, SRC)

import validador_flexfield as v  # noqa: E402

CATALOGO = {
    v.clave_combinacion('01', '210171010', '00'): True,
    v.clave_combinacion('01', '610110010', '4301'): True,
    v.clave_combinacion('01', '610140040', '4601'): False,   # vencida
}
HOY = datetime(2026, 11, 13)
RUT_OK = '12345678-5'


def cab(**cambios):
    fila = {'nro_factura': 'REND-1', 'nro_proveedor': RUT_OK, 'nombre_proveedor': 'Persona Demo',
            'fecha_factura': '10/10/2026', 'fecha_contable': '17/10/2026', 'importe_factura': '10000',
            'div_factura': 'CLP', 'descripcion': 'Rendicion demo',
            'seg1_compania': '01', 'seg2_cuenta': '210171010', 'seg3_ceco': '00'}
    fila.update(cambios)
    return fila


def lin(**cambios):
    fila = {'nro_factura': 'REND-1', 'nro_proveedor': RUT_OK, 'nro_linea': '1', 'monto_linea': '10000',
            'descripcion': 'Peaje', 'seg1_compania': '01', 'seg2_cuenta': '610110010', 'seg3_ceco': '4301'}
    fila.update(cambios)
    return fila


def validar(cabeceras, lineas, catalogo=CATALOGO, **kw):
    return v.validar_csv(pd.DataFrame(cabeceras), pd.DataFrame(lineas),
                         combinaciones=catalogo, hoy=HOY, **kw)


def textos(df, i=0):
    return ' | '.join(t for _, t in df.loc[i, '_mensajes'])


class TestDocumentoCorrecto(unittest.TestCase):
    def test_documento_correcto_queda_valido(self):
        c, l, r = validar([cab()], [lin()])
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.VALIDO)
        self.assertEqual(l.loc[0, 'estado_flexfield'], v.VALIDO)
        self.assertEqual(r['cab_errores'] + r['lin_errores'], 0)


class TestErroresCorregidos(unittest.TestCase):
    """Errores de la version 1.2 detectados antes de la defensa."""

    def test_fix1_sin_catalogo_no_aprueba_a_ciegas(self):
        with self.assertRaises(RuntimeError):
            validar([cab()], [lin()], catalogo=None, exigir_catalogo=True)
        c, _, _ = validar([cab()], [lin()], catalogo=None)
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.ADVERTENCIA)
        self.assertIn('no verificada', textos(c))

    def test_fix2_lineas_no_exigen_fecha_de_factura(self):
        _, l, _ = validar([cab()], [lin()])
        self.assertNotIn('Fecha', l.loc[0, 'advertencia_flexfield'])
        self.assertEqual(l.loc[0, 'estado_flexfield'], v.VALIDO)

    def test_fix3_catalogo_numerico_coincide_con_texto(self):
        conn = sqlite3.connect(':memory:')
        conn.execute('CREATE TABLE flexfield_combinaciones (seg1_compania INT, seg2_cuenta INT, seg3_ceco INT)')
        conn.executemany('INSERT INTO flexfield_combinaciones VALUES (?,?,?)',
                         [(1, 210171010, 0), (1, 610110010, 4301)])
        c, l, _ = v.validar_csv(pd.DataFrame([cab()]), pd.DataFrame([lin()]), conn=conn, hoy=HOY)
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.VALIDO)

    def test_fix4_cero_no_es_vacio(self):
        self.assertFalse(v._vacio('0'))
        self.assertTrue(v._vacio(''))
        self.assertTrue(v._vacio(float('nan')))

    def test_fix5_error_en_linea_rechaza_el_documento_y_no_se_envia(self):
        c, l, _ = validar([cab()], [lin(seg3_ceco='9999')])
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.ERROR)
        cab_ok, lin_ok, rechazados = v.documentos_enviables(c, l)
        self.assertEqual(len(cab_ok), 0)
        self.assertEqual(len(lin_ok), 0)
        self.assertEqual(rechazados, {'REND-1'})


class TestReglasCabecera(unittest.TestCase):
    def assertError(self, cabecera, fragmento, lineas=None):
        c, _, _ = validar([cabecera], lineas if lineas is not None else [lin()])
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.ERROR, textos(c))
        self.assertIn(fragmento, textos(c))

    def test_rut_vacio(self):
        self.assertError(cab(nro_proveedor=''), 'RUT del proveedor vacio')

    def test_rut_con_digito_verificador_incorrecto(self):
        self.assertError(cab(nro_proveedor='12345678-9'), 'digito verificador')

    def test_rut_valido_con_puntos_y_k(self):
        self.assertTrue(v.rut_valido('12.345.678-5'))
        self.assertTrue(v.rut_valido('6-K'))
        self.assertFalse(v.rut_valido('12345678'))

    def test_fecha_inexistente(self):
        self.assertError(cab(fecha_factura='31/02/2026'), 'Fecha de factura invalida')

    def test_fecha_vacia(self):
        self.assertError(cab(fecha_factura=''), 'Fecha de factura vacia')

    def test_importe_cero_o_no_numerico(self):
        self.assertError(cab(importe_factura='0'), 'mayor a cero', [lin(monto_linea='0')])
        self.assertError(cab(importe_factura='abc'), 'no numerico')

    def test_cuadratura_cabecera_vs_lineas(self):
        self.assertError(cab(importe_factura='25000'), 'no cuadra')

    def test_cuadratura_respeta_tolerancia(self):
        c, _, _ = validar([cab(importe_factura='10001')], [lin()])
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.VALIDO)

    def test_documento_sin_lineas(self):
        self.assertError(cab(), 'sin lineas', [lin(nro_factura='OTRO')])

    def test_documento_duplicado(self):
        c, _, _ = validar([cab(), cab()], [lin()])
        self.assertEqual(len(c), 1)
        self.assertIn('duplicado', textos(c))

    def test_combinacion_pasivo_inexistente(self):
        self.assertError(cab(seg2_cuenta='999999999'), 'no existe en el catalogo')

    def test_fecha_futura_es_advertencia(self):
        c, _, _ = validar([cab(fecha_factura='01/01/2030')], [lin()])
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.ADVERTENCIA)

    def test_descripcion_vacia_es_advertencia(self):
        c, _, _ = validar([cab(descripcion='')], [lin()])
        self.assertEqual(c.loc[0, 'estado_flexfield'], v.ADVERTENCIA)


class TestReglasLineas(unittest.TestCase):
    def estado_linea(self, linea):
        _, l, _ = validar([cab()], [linea])
        return l.loc[0, 'estado_flexfield'], l.loc[0, 'advertencia_flexfield']

    def test_combinacion_inexistente(self):
        estado, texto = self.estado_linea(lin(seg3_ceco='9999'))
        self.assertEqual(estado, v.ERROR)
        self.assertIn('no existe', texto)

    def test_combinacion_vencida(self):
        estado, texto = self.estado_linea(lin(seg2_cuenta='610140040', seg3_ceco='4601'))
        self.assertEqual(estado, v.ERROR)
        self.assertIn('vencida', texto)

    def test_segmento_vacio(self):
        estado, texto = self.estado_linea(lin(seg2_cuenta=''))
        self.assertEqual(estado, v.ERROR)
        self.assertIn('Segmento 2', texto)

    def test_monto_cero(self):
        self.assertEqual(self.estado_linea(lin(monto_linea='0'))[0], v.ERROR)

    def test_linea_huerfana(self):
        _, l, _ = validar([cab()], [lin(), lin(nro_factura='NO-EXISTE')])
        self.assertIn('huerfana', l.loc[1, 'advertencia_flexfield'])

    def test_rut_distinto_a_cabecera_es_advertencia(self):
        self.assertEqual(self.estado_linea(lin(nro_proveedor='6-K'))[0], v.ADVERTENCIA)


class TestFlujoDemoCompleto(unittest.TestCase):
    """Ejecuta el ETL completo (modo demo) con los archivos ficticios versionados."""

    def test_flujo_demo_publica_resultados_en_el_panel(self):
        import etl_aux_erp as etl
        with tempfile.TemporaryDirectory() as tmp:
            etl.CONFIG['rutas']['panel_sqlite'] = os.path.join(tmp, 'panel.db')
            etl.CONFIG['database_url'] = ''
            opciones = SimpleNamespace(modo='demo', cabecera=None, lineas=None, una_vez=True,
                                       cada_horas=1, limpiar_panel=True, sin_panel=False)
            self.assertEqual(etl.main(opciones), 0)

            conn = sqlite3.connect(os.path.join(tmp, 'panel.db'))
            estados = dict(conn.execute('SELECT "estadoFlexfield", COUNT(*) FROM "Factura" GROUP BY 1'))
            self.assertEqual(estados, {'APROBADO': 27, 'PENDIENTE': 3, 'RECHAZADO': 10})
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM "RespuestaERP"').fetchone()[0], 30)
            conn.close()

            enviados = pd.read_csv(etl.RUTA_CABECERA_SALIDA, sep=';', dtype=str, encoding='utf-8-sig')
            self.assertNotIn('REND-1009', set(enviados['Nro Factura']))
            self.assertEqual(len(enviados), 30)


if __name__ == '__main__':
    unittest.main()
