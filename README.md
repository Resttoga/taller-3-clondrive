# Clon Drive — Taller 2 Cloud Computing

Documentación de arquitectura:
[sistema](docs/ARQUITECTURA-SISTEMA.md) (contenedores, S3/SQS, flujos) y
[software](docs/ARQUITECTURA-SOFTWARE.md) (módulos, capas, modelo de datos, permisos).

## Servicios (`docker-compose.yml`)

| Servicio | Rol | Puerto |
|---|---|---|
| `localstack` | AWS simulado: S3 guarda los archivos, SQS encola las cargas | 4566 |
| `terraform` | Crea el bucket y las colas en LocalStack y termina | — |
| `postgres` | Usuarios, carpetas, metadatos de archivos y permisos | 5432 |
| `backend` | API NestJS; aplica las migraciones de la BD al arrancar | 3000 |

## Levantar todo

Crear un `.env` en la raíz del repo con las credenciales dada por los contribuidores.

```bash
docker compose up -d --build
curl http://localhost:3000/health
# {"status":"ok","checks":{"database":"ok","s3":"ok","sqs":"ok"}}
```

`docker compose logs -f backend` muestra los logs de la API.

En Docker Compose, el backend carga las variables comunes desde `backend/.env`.
Compose reemplaza `DATABASE_URL`, `LOCALSTACK_ENDPOINT` y `SQS_QUEUE_URL` por
direcciones internas de Docker. `WORKER_DELAY_MS` controla la pausa del worker
para la demo; usa `WORKER_ENABLED=false` en `backend/.env` si quieres dejar los
mensajes pendientes en SQS para inspeccionarlos. Después de cambiar estas
variables, recrea el backend con `docker compose up -d --force-recreate backend`.

## Desarrollar el backend fuera de Docker

```bash
docker compose up -d localstack terraform postgres
cd backend          # requiere backend/.env 
npm install
npm run start:dev
```

Al ejecutar el backend fuera de Docker, asegúrate de cargar las variables de
`backend/.env` en el proceso; allí `localhost` es correcto para PostgreSQL y
LocalStack.


## Estructura del backend

```
backend/src/
├── main.ts                 arranque (CORS, validación, puerto)
├── app.module.ts           solo importa módulos
├── config/                 env.ts: única lectura de variables de entorno
├── common/                 decoradores, DTO y utilidades compartidas
├── database/               TypeORM: entidades, migraciones, data-source (CLI)
├── infrastructure/
│   └── storage/            clientes S3/SQS, StorageService y claves de objetos
└── modules/
    ├── auth/  users/  access/  folders/  files/
    ├── shares/  drive/  uploads/  health/
```

Cada carpeta de `modules/` tiene su `*.module.ts`; los módulos solo dependen de
`common`, `config`, `database`, `infrastructure` y, cuando necesitan permisos,
de `access`. `uploads` contiene el worker que consume la cola SQS.

## Base de datos

- Las entidades (TypeORM) están en `backend/src/database/entities/` y las migraciones en `backend/src/database/migrations/`. El backend aplica las pendientes al iniciar.
- Después de cambiar una entidad: `npm run db:generate -- src/database/migrations/NombreCambio` (con la base de datos levantada) genera la migración comparando las entidades con la base. Revísala y regístrala en `backend/src/database/database.config.ts`.
- `npm run db:run` aplica las migraciones pendientes y `npm run db:revert` deshace la última, sin arrancar la app.

Tablas: `users`, `folders` (árbol con `parent_id`), `files` (con `status` del flujo de carga con cola) y `shares` (permiso `READ` o `EDIT` sobre un archivo o una carpeta, hacia otro usuario por su `username`).
