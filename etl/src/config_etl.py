# coding: utf-8
# =============================================================================
# config_etl.py - Carga centralizada de la configuracion del ETL
#
# Resuelve tres problemas de la version anterior:
#   1. Cada modulo abria 'config/config.yaml' con ruta RELATIVA, por lo que el
#      ETL fallaba si no se ejecutaba exactamente desde la carpeta etl/.
#      Ahora todas las rutas se calculan desde ETL_DIR (ruta absoluta).
#   2. Las credenciales reales vivian en config.yaml. Ahora pueden ir en
#      config.local.yaml (ignorado por git), que sobreescribe al principal.
#   3. Variables de entorno (ETL_MODO, DATABASE_URL) permiten configurar el
#      ETL en Railway sin editar archivos.
# =============================================================================
import os
import sys

import yaml

SRC_DIR = os.path.dirname(os.path.abspath(__file__))
ETL_DIR = os.path.dirname(SRC_DIR)
CONFIG_DIR = os.path.join(ETL_DIR, 'config')


def _merge(base, extra):
    """Mezcla recursiva: los valores de 'extra' pisan a los de 'base'."""
    for clave, valor in (extra or {}).items():
        if isinstance(valor, dict) and isinstance(base.get(clave), dict):
            _merge(base[clave], valor)
        else:
            base[clave] = valor
    return base


def cargar_config():
    with open(os.path.join(CONFIG_DIR, 'config.yaml'), 'r', encoding='utf-8') as f:
        cfg = yaml.safe_load(f) or {}

    # Perfil opcional: config/perfiles/<perfil>.yaml (ej: 'simulado').
    # Se elige con la variable ETL_PERFIL o con el argumento --perfil.
    perfil = _perfil_solicitado()
    if perfil:
        ruta_perfil = os.path.join(CONFIG_DIR, 'perfiles', f'{perfil}.yaml')
        if not os.path.exists(ruta_perfil):
            raise SystemExit(f'No existe el perfil de configuracion: {ruta_perfil}')
        with open(ruta_perfil, 'r', encoding='utf-8') as f:
            _merge(cfg, yaml.safe_load(f) or {})
    cfg['perfil'] = perfil or ''

    ruta_local = os.path.join(CONFIG_DIR, 'config.local.yaml')
    if os.path.exists(ruta_local):
        with open(ruta_local, 'r', encoding='utf-8') as f:
            _merge(cfg, yaml.safe_load(f) or {})

    if os.environ.get('ETL_MODO'):
        cfg['modo'] = os.environ['ETL_MODO'].strip().lower()
    cfg.setdefault('modo', 'demo')
    cfg.setdefault('rutas', {})
    cfg.setdefault('validacion', {})
    cfg.setdefault('panel', {})
    # La variable de entorno manda; si no existe se usa panel.database_url del perfil.
    cfg['database_url'] = (os.environ.get('DATABASE_URL', '').strip()
                           or str(cfg['panel'].get('database_url') or '').strip())
    return cfg


def _perfil_solicitado():
    argv = sys.argv[1:]
    for i, arg in enumerate(argv):
        if arg == '--perfil' and i + 1 < len(argv):
            return argv[i + 1].strip()
        if arg.startswith('--perfil='):
            return arg.split('=', 1)[1].strip()
    return os.environ.get('ETL_PERFIL', '').strip()


def ruta(clave):
    """Devuelve la ruta ABSOLUTA de una entrada del bloque 'rutas'."""
    valor = CONFIG['rutas'][clave]
    return valor if os.path.isabs(valor) else os.path.join(ETL_DIR, valor)


CONFIG = cargar_config()
