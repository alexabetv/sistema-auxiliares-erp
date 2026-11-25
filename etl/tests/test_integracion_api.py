# coding: utf-8
# =============================================================================
# test_integracion_api.py - rinde_gastos.py (codigo de produccion, sin cambios)
# contra la API simulada de Rinde Gastos, por HTTP real.
#
# Ejecutar desde etl/:  python -m unittest discover -s tests -v
# =============================================================================
import os
import socket
import sys
import unittest

ETL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ETL, 'src'))
sys.path.insert(0, os.path.join(ETL, 'herramientas'))

import simulador_sistemas_externos as sim  # noqa: E402
import rinde_gastos as rg                  # noqa: E402
import validador_flexfield as v            # noqa: E402
from config_etl import ruta                # noqa: E402


def _puerto_libre():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class TestExtraccionDesdeApiSimulada(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        puerto = _puerto_libre()
        cls.servidor = sim.iniciar_api(puerto, api_key='clave-test')
        cls.respaldo = {k: dict(d) for k, d in (('v1', rg._V1), ('v2', rg._V2))}
        for d, version in ((rg._V1, 'v1'), (rg._V2, 'v2')):
            d.update({'api_url': f'http://127.0.0.1:{puerto}/{version}', 'api_key': 'clave-test',
                      'page_size': 10, 'max_retries': 1, 'timeout': 5})
        cls.cab, cls.lin = rg.generar_csvs_desde_api()

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        rg._V1.clear(); rg._V1.update(cls.respaldo['v1'])
        rg._V2.clear(); rg._V2.update(cls.respaldo['v2'])

    def test_extrae_rendiciones_y_solicitudes(self):
        tipos = self.cab['tipo_documento'].value_counts().to_dict()
        self.assertEqual(tipos, {'EXPENSE REPORT': 30, 'PREPAYMENT': 6})

    def test_deduplica_paginacion_y_respeta_rango_de_fechas(self):
        nros = list(self.cab['nro_factura'])
        self.assertEqual(nros.count('REND-2025'), 1)
        self.assertNotIn('REND-1999', nros)
        self.assertNotIn('SOL-0', nros)

    def test_separa_iva_en_linea_propia(self):
        self.assertTrue(any(self.lin['descripcion'].str.startswith('[IVA]')))
        self.assertIn('110221020', set(self.lin['seg2_cuenta']))

    def test_completa_rut_desde_catalogo_de_usuarios(self):
        # REND-2001 viene sin EmployeeIdentification: el RUT sale de getUsers
        rut = self.cab.loc[self.cab['nro_factura'] == 'REND-2001', 'nro_proveedor'].iloc[0]
        self.assertTrue(v.rut_valido(rut), rut)

    def test_validador_detecta_problemas_de_origen(self):
        catalogo = v.cargar_combinaciones_csv(ruta('catalogo_combinaciones'))
        cab, _, _ = v.validar_csv(self.cab, self.lin, combinaciones=catalogo)
        estado = dict(zip(cab['nro_factura'], cab['estado_flexfield']))
        for nro in ('REND-2004', 'REND-2007', 'REND-2010', 'REND-2013', 'REND-2016', 'REND-2019', 'REND-2028'):
            self.assertEqual(estado[nro], v.ERROR, nro)
        self.assertEqual(estado['REND-2022'], v.ADVERTENCIA)
        self.assertEqual(estado['REND-2001'], v.VALIDO)

    def test_api_rechaza_clave_incorrecta(self):
        url = rg._V1['api_url']
        self.assertIsNone(rg._get(url, 'clave-mala', 'getUsers', max_retries=1, timeout=5))


if __name__ == '__main__':
    unittest.main()
