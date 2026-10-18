# generar_datos_demo.py
# =============================================================================
# Generador de datos FICTICIOS para demostrar el flujo del ETL sin depender
# de la API real de RindeGastos, del servidor SFTP ni del ERP de TVN.
#
# Util para la defensa de tesis: muestra el mismo resultado final (facturas,
# lineas, errores, respuestas ERP y un registro de control) que produciria
# una corrida real, pero generado localmente con datos inventados.
#
# Requiere: la base de datos PostgreSQL del frontend levantada (docker-compose)
# y la variable de entorno DATABASE_URL apuntando a ella.
#
# Uso:
#   cd etl
#   pip install -r requirements.txt
#   pip install psycopg2-binary python-dotenv
#   python src/generar_datos_demo.py
# =============================================================================

import os
import random
import uuid
from datetime import datetime, timedelta

try:
    import psycopg2
except ImportError:
    raise SystemExit(
        "Falta psycopg2. Instala con: pip install psycopg2-binary"
    )

DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://demo_user:demo_pass@localhost:5432/auxiliares_erp",
)

PROVEEDORES = [
    "Comercial Andina Ltda.",
    "Distribuidora Sur SpA",
    "Soluciones Pacifico SA",
    "Importadora Cordillera Ltda.",
    "Servicios Maipo SpA",
]

ESTADOS = ["APROBADO", "RECHAZADO", "PENDIENTE"]
MOTIVOS_RECHAZO = [
    "Monto no concuerda con orden de compra",
    "Proveedor inhabilitado temporalmente",
    "Factura duplicada en el sistema",
]


def conectar():
    return psycopg2.connect(DATABASE_URL)


def generar_facturas(cur, cantidad=10):
    insertadas = []
    for _ in range(cantidad):
        nro = f"F-DEMO-{uuid.uuid4().hex[:6].upper()}"
        estado = random.choice(ESTADOS)
        importe = round(random.uniform(50_000, 3_000_000), -3)
        fecha = datetime.now() - timedelta(days=random.randint(0, 20))
        descripcion = (
            "Procesado OK" if estado == "APROBADO"
            else "En revision contable" if estado == "PENDIENTE"
            else random.choice(MOTIVOS_RECHAZO)
        )

        cur.execute(
            """
            INSERT INTO "Factura"
                (id, "nroFactura", "nombreProveedor", "importeFactura",
                 "fechaFactura", "estadoFlexfield", "descripcionEstado",
                 "createdAt", "updatedAt")
            VALUES (%s, %s, %s, %s, %s, %s, %s, now(), now())
            RETURNING id
            """,
            (
                uuid.uuid4().hex, nro, random.choice(PROVEEDORES), importe,
                fecha, estado, descripcion,
            ),
        )
        factura_id = cur.fetchone()[0]

        for i, (desc, pct) in enumerate(
            [("Servicio principal", 0.7), ("Materiales asociados", 0.15), ("IVA (19%)", 0.15)], start=1
        ):
            cur.execute(
                """
                INSERT INTO "LineaFactura" (id, "nroLinea", descripcion, "montoLinea", "facturaId")
                VALUES (%s, %s, %s, %s, %s)
                """,
                (uuid.uuid4().hex, i, desc, round(importe * pct), factura_id),
            )

        if estado == "RECHAZADO":
            cur.execute(
                """
                INSERT INTO "ErrorETL" (id, "nroFactura", motivo, fecha)
                VALUES (%s, %s, %s, %s)
                """,
                (uuid.uuid4().hex, nro, descripcion, fecha),
            )
        if estado == "APROBADO" and random.random() > 0.3:
            cur.execute(
                """
                INSERT INTO "RespuestaERP" (id, "nroFactura", "estadoErp", "fechaRespuesta")
                VALUES (%s, %s, %s, %s)
                """,
                (uuid.uuid4().hex, nro, random.choice(["CONTABILIZADO", "EN_PROCESO"]), fecha),
            )

        insertadas.append(nro)
    return insertadas


def registrar_corrida(cur, cantidad, duracion_ms, estado="EXITOSO"):
    cur.execute(
        """
        INSERT INTO "ControlETL" (id, "fechaEjecucion", estado, "registrosProcesados", "duracionMs")
        VALUES (%s, now(), %s, %s, %s)
        """,
        (uuid.uuid4().hex, estado, cantidad, duracion_ms),
    )


def main():
    inicio = datetime.now()
    print(f"Conectando a la base de datos demo...")
    conn = conectar()
    conn.autocommit = False
    try:
        with conn.cursor() as cur:
            print("Generando facturas ficticias...")
            nuevas = generar_facturas(cur, cantidad=10)
            duracion_ms = int((datetime.now() - inicio).total_seconds() * 1000)
            registrar_corrida(cur, len(nuevas), duracion_ms)
        conn.commit()
        print(f"Listo. Se crearon {len(nuevas)} facturas ficticias nuevas: {', '.join(nuevas)}")
        print("Revisa el panel web (pestaña 'ETL Control') para ver el registro de esta corrida.")
    except Exception as e:
        conn.rollback()
        print(f"Error, se revirtieron los cambios: {e}")
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    main()
