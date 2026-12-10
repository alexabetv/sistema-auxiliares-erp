# coding: utf-8
"""Rendiciones del portal del rendidor: lectura, validacion y publicacion (SQLite)."""
import os
import sys
import tempfile
import unittest
from datetime import datetime

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src'))

import panel_db  # noqa: E402
import validador_flexfield as v  # noqa: E402

RUT = '9998500-3'
CATALOGO = {
    ('1', '210171010', '0'): True,
    ('1', '610120020', '4301'): True,
    ('1', '110221020', '4301'): True,
    ('1', '610140040', '4301'): False,
}


def _insertar_rendicion(conn, numero, lineas, estado='ENVIADA'):
    rid = f'r{numero}'
    total = sum(l['total'] for l in lineas)
    conn.execute(
        'INSERT INTO "RendicionPortal" ("id", "numero", "usuarioId", "rut", "nombre", "fechaDocumento", '
        '"descripcion", "anticipo", "total", "estado", "creadaEn") VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',
        (rid, numero, 'u1', RUT, 'Camila Rojas Fuentes', datetime(2026, 11, 10), 'Visita a terreno', None,
         total, estado, datetime(2026, 11, 11)),
    )
    for i, l in enumerate(lineas, start=1):
        conn.execute(
            'INSERT INTO "LineaRendicionPortal" ("id", "rendicionId", "nroLinea", "fecha", "tipoGasto", '
            '"cuenta", "centroCosto", "descripcion", "nroComprobante", "conIva", "neto", "iva", "total") '
            'VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',
            (f'{rid}-{i}', rid, i, datetime(2026, 11, 10), 'Alimentacion', l['cuenta'], '4301',
             'Almuerzo equipo', 'B-123', l['iva'] > 0, l['total'] - l['iva'], l['iva'], l['total']),
        )
    conn.commit()


class TestPortal(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.conn = panel_db.conectar(None, os.path.join(self.tmp.name, 'panel.db'))

    def tearDown(self):
        self.conn.close()   # en Windows, antes de borrar el directorio temporal
        self.tmp.cleanup()

    def test_linea_con_iva_genera_neto_e_iva(self):
        _insertar_rendicion(self.conn, 1, [{'cuenta': '610120020', 'total': 11900, 'iva': 1900}])
        cab, lin, numeros = panel_db.leer_rendiciones_portal(self.conn)
        self.assertEqual(numeros, [1])
        self.assertEqual(cab.iloc[0]['nro_factura'], 'REND-3001')
        self.assertEqual(cab.iloc[0]['origen'], 'PORTAL')
        self.assertEqual(list(lin['monto_linea']), ['10000', '1900'])
        self.assertEqual(list(lin['seg2_cuenta']), ['610120020', '110221020'])
        self.assertTrue(lin.iloc[1]['descripcion'].startswith('[IVA]'))

    def test_rendicion_valida_y_rut_publicado(self):
        _insertar_rendicion(self.conn, 1, [{'cuenta': '610120020', 'total': 11900, 'iva': 1900}])
        cab, lin, _ = panel_db.leer_rendiciones_portal(self.conn)
        cab_val, lin_val, resumen = v.validar_csv(cab, lin, combinaciones=CATALOGO, hoy=datetime(2026, 11, 20))
        self.assertEqual(resumen['cab_validas'], 1, cab_val.iloc[0]['advertencia_flexfield'])
        panel_db.publicar_validacion(self.conn, cab_val, lin_val)
        fila = self.conn.execute('SELECT "rutRendidor", "estadoFlexfield" FROM "Factura"').fetchone()
        self.assertEqual(fila, (RUT, 'APROBADO'))

    def _publicar_rendicion_valida(self):
        cab, lin, _ = panel_db.leer_rendiciones_portal(self.conn)
        cab_val, lin_val, _ = v.validar_csv(cab, lin, combinaciones=CATALOGO, hoy=datetime(2026, 11, 20))
        panel_db.publicar_validacion(self.conn, cab_val, lin_val)
        return self.conn.execute('SELECT "estadoFlexfield", "descripcionEstado" FROM "Factura"').fetchone()

    def test_etl_reemplaza_documento_recien_recibido(self):
        # El panel lo publica PENDIENTE al enviarlo; el ETL pone su resultado
        _insertar_rendicion(self.conn, 1, [{'cuenta': '610120020', 'total': 11900, 'iva': 1900}])
        self.conn.execute(
            'INSERT INTO "Factura" ("id", "nroFactura", "nombreProveedor", "importeFactura", "fechaFactura", '
            '"estadoFlexfield", "descripcionEstado", "rutRendidor", "createdAt", "updatedAt") '
            'VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',
            ('f1', 'REND-3001', 'Camila Rojas Fuentes', 11900, datetime(2026, 11, 10), 'PENDIENTE',
             'Recibida desde el portal: pendiente de revisión', RUT, datetime(2026, 11, 11), datetime(2026, 11, 11)),
        )
        self.conn.commit()
        self.assertEqual(self._publicar_rendicion_valida()[0], 'APROBADO')

    def test_etl_respeta_decision_manual(self):
        _insertar_rendicion(self.conn, 1, [{'cuenta': '610120020', 'total': 11900, 'iva': 1900}])
        self.assertEqual(self._publicar_rendicion_valida()[0], 'APROBADO')
        self.conn.execute(
            'UPDATE "Factura" SET "estadoFlexfield" = %s, "descripcionEstado" = %s',
            ('RECHAZADO', 'Rechazado manualmente'),
        )
        self.conn.commit()
        self.assertEqual(self._publicar_rendicion_valida(), ('RECHAZADO', 'Rechazado manualmente'))

    def test_combinacion_vencida_rechaza_rendicion_del_portal(self):
        _insertar_rendicion(self.conn, 2, [{'cuenta': '610140040', 'total': 5000, 'iva': 0}])
        cab, lin, _ = panel_db.leer_rendiciones_portal(self.conn)
        cab_val, _, _ = v.validar_csv(cab, lin, combinaciones=CATALOGO, hoy=datetime(2026, 11, 20))
        self.assertEqual(cab_val.iloc[0]['estado_flexfield'], v.ERROR)

    def test_anuladas_no_se_leen_y_procesadas_se_marcan(self):
        _insertar_rendicion(self.conn, 1, [{'cuenta': '610120020', 'total': 5000, 'iva': 0}])
        _insertar_rendicion(self.conn, 2, [{'cuenta': '610120020', 'total': 5000, 'iva': 0}], estado='ANULADA')
        _, _, numeros = panel_db.leer_rendiciones_portal(self.conn)
        self.assertEqual(numeros, [1])
        panel_db.marcar_portal_procesadas(self.conn, numeros)
        estados = dict(self.conn.execute('SELECT "numero", "estado" FROM "RendicionPortal"').fetchall())
        self.assertEqual(estados, {1: 'PROCESADA', 2: 'ANULADA'})

    def test_publicar_catalogo_con_formato_del_csv(self):
        self.assertEqual(panel_db.publicar_catalogo(self.conn, CATALOGO), 4)
        filas = set(self.conn.execute(
            'SELECT "compania", "cuenta", "centroCosto", "vigente" FROM "CombinacionContable"').fetchall())
        self.assertIn(('01', '210171010', '00', 1), filas)
        self.assertIn(('01', '610140040', '4301', 0), filas)

    def test_sin_rendiciones_devuelve_vacio(self):
        cab, lin, numeros = panel_db.leer_rendiciones_portal(self.conn)
        self.assertEqual((len(cab), len(lin), numeros), (0, 0, []))


if __name__ == '__main__':
    unittest.main()
