# probar_conexion_sftp.py - Prueba manual de conexion SFTP (solo produccion)
#
# Las credenciales reales se sacaron de aqui por seguridad. Antes de correr
# este test, carga los valores reales desde variables de entorno o desde
# config/config.local.yaml (archivo que nunca se sube a un repositorio).

import os
import paramiko

HOST    = os.environ.get('SFTP_HOST', 'localhost')
PORT    = int(os.environ.get('SFTP_PORT', '22'))
USUARIO = os.environ.get('SFTP_USER', 'REEMPLAZAR_USUARIO')
CLAVE   = os.environ.get('SFTP_PASSWORD', 'REEMPLAZAR_PASSWORD')
RUTA    = os.environ.get('SFTP_RUTA', '/')

try:
    print(f'Conectando a {HOST}:{PORT}...')

    cliente = paramiko.SSHClient()
    cliente.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    cliente.connect(
        hostname=HOST,
        port=PORT,
        username=USUARIO,
        password=CLAVE,
        timeout=10
    )

    sftp = cliente.open_sftp()
    print('Conexion exitosa!')

    archivos = sftp.listdir(RUTA)
    print(f'Archivos en {RUTA}:')
    for archivo in archivos:
        print(f'   - {archivo}')

    sftp.close()
    cliente.close()

except Exception as e:
    print(f'Error de conexion: {e}')
