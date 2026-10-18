# Sistema Auxiliares ERP

Proyecto de titulo: sistema que automatiza la integracion de facturas entre
RindeGastos y un ERP contable, con un panel web de gestion y seguimiento.

> **Nota sobre los datos:** esta version del proyecto usa datos 100% ficticios
> (proveedores, montos, usuarios de prueba). No contiene informacion real de
> ninguna empresa. Las credenciales reales que en algun momento estuvieron en
> este repositorio fueron removidas y reemplazadas por valores de ejemplo.

## Estructura del proyecto

| Carpeta | Contenido |
|---|---|
| `frontend/` | Panel web (Next.js + PostgreSQL). Login real y datos reales conectados a la BD. |
| `etl/` | Proceso Python que extrae, valida y envia facturas al ERP. Incluye `generar_datos_demo.py` para demostrar el flujo sin depender de sistemas externos. |
| `database/` | Documentacion del esquema de base de datos (`schema.sql`). |
| `docs/` | Documentos de avance y entregables de cada fase del proyecto de titulo. |
| `evidence/` | Capturas de pantalla / evidencia de avance. |
| `presentation/` | Material para la presentacion final. |

## Como probarlo rapido (local, con Docker)

```bash
cd frontend
docker-compose up
```

Luego abre http://localhost:3000 y entra con:
- Correo: `admin@demo.local`
- Contraseña: `Demo1234!`

Ver `frontend/README.md` para mas detalle.

## Como desplegarlo en internet (sin saber de servidores)

Ver **[DEPLOY.md](./DEPLOY.md)** — guia paso a paso usando Railway, pensada para
alguien sin experiencia administrando servidores.

## Componentes

### Frontend (`frontend/`)
Panel de gestion con login, listado de facturas, deteccion de errores,
respuestas del ERP e historial de corridas del ETL. Next.js + PostgreSQL + Prisma.

### ETL (`etl/`)
Script en Python que: obtiene rendiciones desde la API de RindeGastos, las valida
contra reglas de negocio, las sube a MySQL, genera CSV de salida y los transfiere
por SFTP al ERP destino. Para la demo, `etl/src/generar_datos_demo.py` cumple el
mismo rol sin depender de esos sistemas externos (requiere solo la base de datos
del frontend).

### Base de datos (`database/`)
El esquema real se gestiona con Prisma (`frontend/prisma/schema.prisma` +
migraciones). `schema.sql` es la misma estructura en SQL plano, para consulta y
documentacion.
