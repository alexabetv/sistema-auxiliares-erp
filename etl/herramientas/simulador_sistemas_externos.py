# coding: utf-8
# =============================================================================
# simulador_sistemas_externos.py - Reemplaza a Rinde Gastos y al ERP de TVN
#
# Ya no hay acceso a los sistemas de TVN. Este simulador levanta en tu
# computador dos piezas que se comportan como ellos, para que el ETL corra
# en modo PRODUCCION, con su codigo original y sin modificarlo:
#
#   1. API REST de Rinde Gastos (v1 y v2) en http://localhost:8085
#        /v1/getUsers            -> {"Users": [...],          "Records": {...}}
#        /v1/getExpenseReports   -> {"ExpenseReports": [...], "Records": {...}}
#        /v1/getExpenses         -> {"Expenses": [...]}   (filtro ReportId)
#        /v2/getFundsRequest     -> {"FundsRequest": [...],   "Records": {...}}
#      Exige "Authorization: Bearer <api_key>", pagina con page/pageSize,
#      filtra por StartDate/EndDate y devuelve los mismos campos que lee
#      rinde_gastos.py (CategoryCode, TaxName/TaxType, ExtraFields, etc.).
#
#   2. ERP destino: vigila la carpeta compartida con el servidor SFTP
#      (data/sftp_docker). Cuando el ETL sube un *_Cabecera.csv a in/, el ERP
#      simulado deja su respuesta *_respuesta.out en out/, igual que el ERP real.
#
# Los datos son 100 % ficticios y deterministas. Incluyen casos con problemas
# reales de origen (RUT mal ingresado, centro de costo inexistente, gasto en
# cero, paginacion con duplicados...) para mostrar que el ETL los detecta.
#
# Uso (desde la carpeta etl/):
#     python herramientas/simulador_sistemas_externos.py
#     python herramientas/simulador_sistemas_externos.py --fallar-una-vez
#         (la API responde 503 una vez, para mostrar los reintentos del ETL)
# Detener con Ctrl+C.
# =============================================================================
import argparse
import json
import os
import random
import sys
import threading
import time
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

ETL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ETL_DIR, 'src'))

API_KEY_POR_DEFECTO = 'clave-simulada-demo'
SEMILLA = 2026

PERSONAS = [
    ('Camila', 'Rojas Fuentes'), ('Matias', 'Soto Herrera'), ('Valentina', 'Diaz Morales'),
    ('Benjamin', 'Castro Pino'), ('Fernanda', 'Lagos Riquelme'), ('Joaquin', 'Vera Salinas'),
    ('Antonia', 'Munoz Bravo'), ('Tomas', 'Araya Contreras'), ('Isidora', 'Pena Valdes'),
    ('Diego', 'Navarro Toledo'), ('Javiera', 'Sepulveda Rios'), ('Lucas', 'Fuentealba Ortiz'),
    ('Martina', 'Gallardo Paz'),      # usuario 1013: sin RUT en Rinde Gastos
    ('Agustin', 'Reyes Molina'),      # usuario 1014: RUT mal digitado
]
CATEGORIAS = {
    '610110010': ('Movilizacion', ['Peaje ruta 68', 'Estacionamiento', 'Pasaje bus a Rancagua']),
    '610120020': ('Alimentacion', ['Almuerzo equipo de prensa', 'Colacion turno noche']),
    '610130030': ('Traslados', ['Taxi a locacion', 'Traslado aeropuerto']),
    '610140040': ('Materiales', ['Pilas para microfonos', 'Cinta gaffer', 'Cables XLR']),
}
CECOS = {'4301': 'Prensa', '4601': 'Deportes', '5201': 'Produccion'}


def _rut(cuerpo, dv_incorrecto=False):
    suma, factor = 0, 2
    for d in reversed(str(cuerpo)):
        suma += int(d) * factor
        factor = 2 if factor == 7 else factor + 1
    resto = 11 - (suma % 11)
    dv = '0' if resto == 11 else 'K' if resto == 10 else str(resto)
    if dv_incorrecto:
        dv = '1' if dv != '1' else '2'
    return f'{cuerpo}-{dv}'


def _extra(ceco=None, programa='00000', temporada=None):
    campos = []
    if ceco:
        campos.append({'Name': 'Centro de Costo', 'Code': ceco, 'Value': f'{ceco} - {CECOS.get(ceco, "Desconocido")}'})
    campos.append({'Name': 'Programa', 'Code': programa, 'Value': f'{programa} - Sin programa'})
    campos.append({'Name': 'Temporada', 'Code': temporada or str(date.today().year)})
    return campos


def generar_datos(hoy=None):
    """Construye usuarios, rendiciones (ER), gastos y solicitudes de fondos (SOL)."""
    hoy = hoy or date.today()
    rnd = random.Random(SEMILLA)
    base = hoy - timedelta(days=45)

    usuarios = []
    for i, (nombre, apellido) in enumerate(PERSONAS):
        uid = 1001 + i
        if uid == 1013:
            identificacion = ''
        else:
            identificacion = _rut(rnd.randint(8_000_000, 21_999_999), dv_incorrecto=(uid == 1014))
        usuarios.append({'Id': uid, 'Identification': identificacion,
                         'FirstName': nombre, 'LastName': apellido, 'Email': f'usuario{uid}@demo.local'})

    rendiciones, gastos = [], []
    fondos = [7001 + i for i in range(6)]
    gasto_id = 50001

    for i in range(30):
        numero = 2001 + i
        er_id = 9001 + i
        usuario = usuarios[i % 12]
        if numero == 2007:
            usuario = usuarios[13]
        if numero == 2010:
            usuario = usuarios[12]
        envio = base + timedelta(days=rnd.randint(0, 35))
        ceco = rnd.choice(list(CECOS))
        n_gastos = 0 if numero == 2028 else rnd.randint(1, 4)
        total_er = 0

        for g in range(n_gastos):
            cuenta = rnd.choice(list(CATEGORIAS))
            if cuenta == '610140040' and ceco == '4301':
                cuenta = '610110010'
            categoria, descripciones = CATEGORIAS[cuenta]
            total = rnd.randrange(3_000, 60_000, 10)
            impuesto = rnd.random()
            gasto = {
                'Id': gasto_id, 'ReportId': er_id, 'ExpenseReportId': er_id,
                'Total': total, 'Net': total, 'Tax': 0, 'TaxName': 'Exento', 'TaxType': 'Exempt',
                'Currency': 'CLP', 'CategoryCode': cuenta, 'Category': categoria,
                'Note': rnd.choice(descripciones), 'IssueDate': envio.isoformat(),
                'ExtraFields': _extra(ceco),
            }
            if impuesto < 0.3:                       # boleta/factura con IVA 19 %
                neto = round(total / 1.19)
                gasto.update({'Net': neto, 'Tax': total - neto, 'TaxName': 'IVA', 'TaxType': 'Normal'})
            elif impuesto < 0.4:                     # impuesto especifico (OTHER TAX)
                neto = round(total * 0.9)
                gasto.update({'Net': neto, 'Tax': total - neto, 'TaxName': 'Impuesto Especifico',
                              'TaxType': 'Other', 'Note': 'Combustible camioneta movil'})
            # ---- casos sembrados ----
            if numero == 2004 and g == 0:
                gasto['ExtraFields'] = _extra('9999')              # CeCo inexistente
            if numero == 2013 and g == 0:
                gasto['CategoryCode'], gasto['ExtraFields'] = '610140040', _extra('4301')  # combinacion vencida
            if numero == 2016 and g == 0:
                gasto.update({'Total': 0, 'Net': 0, 'Tax': 0})    # gasto en cero
            if numero == 2019 and g == 0:
                gasto['ExtraFields'] = _extra(None)                # sin centro de costo
            gastos.append(gasto)
            total_er += gasto['Total']
            gasto_id += 1

        nota = '' if numero == 2022 else f'Rendicion de gastos {envio.strftime("%m/%Y")} - {usuario["FirstName"]}'
        rendiciones.append({
            'Id': er_id, 'ReportNumber': str(numero), 'Title': nota, 'Note': nota,
            'EmployeeId': usuario['Id'],
            # Rinde Gastos no siempre trae el RUT en la rendicion: el ETL lo
            # completa con el catalogo de usuarios (getUsers).
            'EmployeeIdentification': '' if i % 3 == 0 else usuario['Identification'],
            'EmployeeName': '' if i % 4 == 0 else f'{usuario["FirstName"]} {usuario["LastName"]}',
            'SendDate': envio.isoformat(), 'CloseDate': (envio + timedelta(days=5)).isoformat(),
            'Currency': 'CLP', 'ReportTotal': total_er, 'NbrExpenses': n_gastos,
            'FundId': fondos[i % len(fondos)] if i % 5 else 0,
            'ExtraFields': [],
        })

    # Rendicion fuera del rango de fechas: la API no la devuelve
    rendiciones.append({**rendiciones[0], 'Id': 9999, 'ReportNumber': '1999',
                        'SendDate': (hoy - timedelta(days=200)).isoformat(), 'NbrExpenses': 0})
    # Paginacion inconsistente: REND-2025 aparece dos veces
    rendiciones.insert(12, dict(rendiciones[24]))

    solicitudes = []
    for i, fund_id in enumerate(fondos):
        usuario = usuarios[(i * 5) % 12]
        fecha = base + timedelta(days=rnd.randint(0, 20))
        solicitudes.append({
            'Id': 300 + i, 'FundId': fund_id, 'Currency': 'CLP',
            'Amount': rnd.randrange(50_000, 400_000, 1000),
            'RequestDate': fecha.isoformat(), 'ClosedDate': (fecha + timedelta(days=2)).isoformat(),
            'EmployeeId': usuario['Id'], 'EmployeeIdentification': usuario['Identification'],
            'EmployeeName': f'{usuario["FirstName"]} {usuario["LastName"]}',
            'Note': f'Fondo por rendir cobertura en terreno - {usuario["FirstName"]}',
            'ExtraFields': _extra(rnd.choice(list(CECOS))),
        })
    solicitudes.append({**solicitudes[0], 'Id': 399, 'FundId': 0})       # sin FundId: se omite
    solicitudes.append(dict(solicitudes[2]))                              # duplicada: se deduplica

    return {'usuarios': usuarios, 'rendiciones': rendiciones, 'gastos': gastos, 'solicitudes': solicitudes}


CASOS_SEMBRADOS = """
 Casos con problemas en el origen (asi los deberia tratar el ETL):
   REND-2004  gasto con centro de costo 9999 (no existe)        -> RECHAZADO
   REND-2007  RUT del rendidor mal digitado (DV incorrecto)      -> RECHAZADO
   REND-2010  rendidor sin RUT en Rinde Gastos                   -> RECHAZADO
   REND-2013  combinacion contable vencida                       -> RECHAZADO
   REND-2016  gasto con monto 0                                  -> RECHAZADO
   REND-2019  gasto sin centro de costo                          -> RECHAZADO
   REND-2028  rendicion sin gastos (linea de respaldo sin CeCo)  -> RECHAZADO
   REND-2022  rendicion sin descripcion                          -> PENDIENTE
   REND-2025  duplicada entre paginas de la API                  -> el ETL la deduplica
   REND-1999  fuera del rango de 60 dias                         -> la API no la entrega
   SOL con FundId 0 / SOL duplicada                              -> el ETL las omite/deduplica
"""


# =============================================================================
# API REST
# =============================================================================

class EstadoServidor:
    def __init__(self, datos, api_key, fallar_una_vez):
        self.datos = datos
        self.api_key = api_key
        self.fallo_pendiente = fallar_una_vez
        self.lock = threading.Lock()


def _en_rango(fecha_iso, desde, hasta):
    if not fecha_iso:
        return True
    f = fecha_iso[:10]
    return (not desde or f >= desde) and (not hasta or f <= hasta)


def _paginar(lista, params, clave):
    pagina = max(int(params.get('page', ['1'])[0]), 1)
    tamano = max(int(params.get('pageSize', ['100'])[0]), 1)
    paginas = max((len(lista) + tamano - 1) // tamano, 1)
    inicio = (pagina - 1) * tamano
    return {clave: lista[inicio:inicio + tamano],
            'Records': {'Total': len(lista), 'Pages': paginas, 'Page': pagina}}


def crear_manejador(estado):
    class Manejador(BaseHTTPRequestHandler):
        def log_message(self, formato, *args):
            sys.stdout.write(f'  [API] {self.address_string()} {formato % args}\n')

        def _responder(self, codigo, cuerpo):
            datos = json.dumps(cuerpo, ensure_ascii=False).encode('utf-8')
            self.send_response(codigo)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(datos)))
            self.end_headers()
            self.wfile.write(datos)

        def do_GET(self):
            url = urlsplit(self.path)
            params = parse_qs(url.query)
            if self.headers.get('Authorization', '') != f'Bearer {estado.api_key}':
                return self._responder(401, {'error': 'API key invalida o ausente'})

            ruta = url.path.rstrip('/')
            with estado.lock:
                if estado.fallo_pendiente and ruta.endswith('getExpenseReports'):
                    estado.fallo_pendiente = False
                    return self._responder(503, {'error': 'Servicio temporalmente no disponible'})

            desde = params.get('StartDate', [''])[0]
            hasta = params.get('EndDate', [''])[0]
            d = estado.datos

            if ruta == '/v1/getUsers':
                return self._responder(200, _paginar(d['usuarios'], params, 'Users'))
            if ruta == '/v1/getExpenseReports':
                lista = [r for r in d['rendiciones'] if _en_rango(r['SendDate'], desde, hasta)]
                return self._responder(200, _paginar(lista, params, 'ExpenseReports'))
            if ruta == '/v1/getExpenses':
                report_id = params.get('ReportId', [''])[0]
                lista = [g for g in d['gastos'] if str(g['ReportId']) == report_id]
                return self._responder(200, {'Expenses': lista})
            if ruta == '/v2/getFundsRequest':
                lista = [s for s in d['solicitudes'] if _en_rango(s['RequestDate'], desde, hasta)]
                return self._responder(200, _paginar(lista, params, 'FundsRequest'))
            return self._responder(404, {'error': f'Endpoint no encontrado: {ruta}'})

    return Manejador


def iniciar_api(puerto, api_key=API_KEY_POR_DEFECTO, fallar_una_vez=False, hoy=None):
    """Levanta la API en un hilo. Retorna el servidor (usar .shutdown() para detenerlo)."""
    estado = EstadoServidor(generar_datos(hoy), api_key, fallar_una_vez)
    servidor = ThreadingHTTPServer(('0.0.0.0', puerto), crear_manejador(estado))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    return servidor


# =============================================================================
# ERP SIMULADO (vigila la carpeta del servidor SFTP)
# =============================================================================

def vigilar_erp(carpeta_sftp, detener, intervalo=1.0):
    import erp_simulado
    carpeta_in = os.path.join(carpeta_sftp, 'in')
    # Los CSV que ya estaban en in/ al arrancar son de corridas anteriores y
    # ya tienen respuesta: se marcan como vistos para no responderlos de nuevo
    # (antes, reiniciar el simulador duplicaba las respuestas del ERP).
    vistos = {}
    if os.path.isdir(carpeta_in):
        for nombre in os.listdir(carpeta_in):
            if nombre.endswith('_Cabecera.csv'):
                vistos[nombre] = os.path.getmtime(os.path.join(carpeta_in, nombre))
    while not detener.is_set():
        if os.path.isdir(carpeta_in):
            for nombre in os.listdir(carpeta_in):
                if not nombre.endswith('_Cabecera.csv'):
                    continue
                ruta = os.path.join(carpeta_in, nombre)
                firma = os.path.getmtime(ruta)
                if vistos.get(nombre) == firma:
                    continue
                time.sleep(0.5)   # dar tiempo a que termine la subida del archivo de lineas
                try:
                    erp_simulado.procesar_en_erp(carpeta_sftp)
                    vistos[nombre] = firma
                    print(f'  [ERP] {nombre} recibido -> respuesta dejada en out/')
                except Exception as e:
                    print(f'  [ERP] Error procesando {nombre}: {e}')
        detener.wait(intervalo)


def main():
    p = argparse.ArgumentParser(description='Simulador de Rinde Gastos (API) y del ERP (SFTP)')
    p.add_argument('--puerto', type=int, default=8085)
    p.add_argument('--api-key', default=API_KEY_POR_DEFECTO)
    p.add_argument('--carpeta-sftp', default=os.path.join(ETL_DIR, 'data', 'sftp_docker'),
                   help='Carpeta compartida con el contenedor SFTP')
    p.add_argument('--fallar-una-vez', action='store_true',
                   help='Responde 503 la primera vez, para mostrar los reintentos del ETL')
    args = p.parse_args()

    for sub in ('in', 'out'):
        os.makedirs(os.path.join(args.carpeta_sftp, sub), exist_ok=True)

    servidor = iniciar_api(args.puerto, args.api_key, args.fallar_una_vez)
    detener = threading.Event()
    threading.Thread(target=vigilar_erp, args=(args.carpeta_sftp, detener), daemon=True).start()

    print('=' * 72)
    print(' SIMULADOR DE SISTEMAS EXTERNOS (datos 100 % ficticios)')
    print('=' * 72)
    print(f' API Rinde Gastos v1 : http://localhost:{args.puerto}/v1')
    print(f' API Rinde Gastos v2 : http://localhost:{args.puerto}/v2')
    print(f' ERP vigilando       : {os.path.join(args.carpeta_sftp, "in")}')
    print(CASOS_SEMBRADOS)
    print(' Ctrl+C para detener.')
    print('=' * 72)
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print('\nDeteniendo simulador...')
        detener.set()
        servidor.shutdown()


if __name__ == '__main__':
    main()
