# Clon Drive — Taller 2 Cloud Computing
## Servicios

| Servicio |
|---|---|---|
| `localstack` |
| `terraform` | 
| `postgres` | 
| `backend` | 

## Levantar todo

Crear un `.env` en la raíz del proyecto con las credenciales de localstack.

```LOCALSTACK_AUTH_TOKEN= token aqui```


```bash
docker compose up -d --build
# {"status":"ok","checks":{"database":"ok","s3":"ok","sqs":"ok"}}
```

`docker compose logs -f backend` muestra los logs de la API.

En Docker Compose, el backend carga las variables comunes desde `backend/.env`.
Compose reemplaza `DATABASE_URL`, `LOCALSTACK_ENDPOINT` y `SQS_QUEUE_URL` por
direcciones internas de Docker. `WORKER_DELAY_MS` controla la pausa del worker
para la demo; usa `WORKER_ENABLED=false` en `backend/.env` si quieres dejar los
mensajes pendientes en SQS para inspeccionarlos. Después de cambiar estas
variables, recrea el backend con `docker compose up -d --force-recreate backend`.

## Base de datos

- Las entidades (TypeORM) están en `backend/src/database/entities/` y las migraciones en `backend/src/database/migrations/`. El backend aplica las pendientes al iniciar.
- Después de cambiar una entidad: `npm run db:generate -- src/database/migrations/NombreCambio` (con la base de datos levantada) genera la migración comparando las entidades con la base. Revísala y regístrala en `backend/src/database/database.config.ts`.
- `npm run db:run` aplica las migraciones pendientes y `npm run db:revert` deshace la última, sin arrancar la app.

Tablas: `users`, `folders` (árbol con `parent_id`), `files` (con `status` del flujo de carga con cola) y `shares` (permiso `READ` o `EDIT` sobre un archivo o una carpeta, hacia otro usuario por su `username`).
