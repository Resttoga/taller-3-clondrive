# Arquitectura del sistema

Vista de despliegue de Clon Drive: qué procesos corren, cómo se comunican y qué
persiste cada uno. Todo el entorno se levanta con `docker compose up -d --build`.

> La arquitectura interna del código (módulos, capas, modelo de datos) está en
> [ARQUITECTURA-SOFTWARE.md](./ARQUITECTURA-SOFTWARE.md).

## 1. Vista general

```mermaid
flowchart LR
    User(["👤 Usuario"])
    Browser["Navegador<br/>SPA React"]

    subgraph Host["Máquina local · Docker Compose"]
        direction LR

        subgraph FE["frontend_drive · :8080"]
            Nginx["Nginx<br/>sirve la SPA y<br/>proxy /api/*"]
        end

        subgraph BE["backend_drive · :3000"]
            API["API REST<br/>NestJS"]
            Worker["UploadWorker<br/>(mismo proceso)"]
        end

        subgraph DB["postgres_drive · :5432"]
            PG[("PostgreSQL 17<br/>users · folders<br/>files · shares")]
        end

        subgraph LS["localstack_drive · :4566"]
            S3[("S3<br/>drive-clon-storage")]
            SQS[["SQS<br/>drive-upload-queue"]]
            DLQ[["SQS DLQ<br/>drive-upload-queue-dlq"]]
        end

        TF["terraform_drive<br/>(job de una sola vez)"]

        V1[("volumen pgdata")]
        V2[("./volume<br/>persistencia LocalStack")]
    end

    User --> Browser
    Browser -->|"HTTP :8080<br/>descarga la SPA"| Nginx
    Browser -->|"HTTP :3000 · JWT<br/>VITE_API_URL"| API
    Nginx -.->|"/api/* mismo origen<br/>(arrastrar al escritorio)"| API

    API -->|"TypeORM · SQL"| PG
    API -->|"put / get / head / copy / delete"| S3
    API -->|"SendMessage { fileId }"| SQS
    Worker -->|"ReceiveMessage<br/>long polling"| SQS
    Worker -->|"verifica y mueve objeto"| S3
    Worker -->|"actualiza estado"| PG
    SQS -->|"tras 3 recepciones fallidas"| DLQ

    TF -->|"crea bucket, CORS y colas"| LS
    PG --- V1
    LS --- V2
```

## 2. Componentes

| Componente | Imagen / tecnología | Puerto | Responsabilidad | Persistencia |
|---|---|---|---|---|
| **frontend** | Nginx + build de Vite (React 19) | `8080` | Sirve la SPA (con *fallback* a `index.html`) y reenvía `/api/*` al backend sin límite de tamaño ni *buffering*, conservando `Range`. | — |
| **backend** | Node 24 · NestJS 12 | `3000` | API REST, autenticación JWT, permisos, metadatos y el worker de cargas. Aplica las migraciones al arrancar. | — (sin estado) |
| **postgres** | `postgres:17-alpine` | `5432` | Usuarios, carpetas, metadatos de archivos y permisos de compartición. | volumen `pgdata` |
| **localstack** | `localstack/localstack` (`SERVICES=s3,sqs`) | `4566` | AWS simulado: S3 guarda el contenido de los archivos; SQS orquesta el procesamiento. | `./volume` (`PERSISTENCE=1`) |
| **terraform** | `hashicorp/terraform` | — | Crea el bucket y las colas en LocalStack y termina. | `terraform.tfstate` local |

### Recursos de AWS simulados

| Recurso | Nombre | Configuración |
|---|---|---|
| Bucket S3 | `drive-clon-storage` | CORS abierto para `GET/PUT/POST/DELETE/HEAD`, `force_destroy` |
| Cola SQS | `drive-upload-queue` | *Long polling* 10 s · retención 1 día · `maxReceiveCount = 3` |
| DLQ | `drive-upload-queue-dlq` | Retención 14 días |

### Convención de claves en S3

| Clave | Cuándo |
|---|---|
| `pending/{fileId}` | Recién subido, aún sin validar |
| `files/{ownerId}/{fileId}` | Ruta final, tras el procesamiento del worker |

## 3. Orden de arranque

```mermaid
flowchart LR
    LS["localstack<br/>healthcheck /_localstack/health"] -->|"service_healthy"| TF["terraform<br/>apply"]
    TF -->|"service_completed_successfully"| BE["backend"]
    PG["postgres<br/>pg_isready"] -->|"service_healthy"| BE
    BE -->|"depends_on"| FE["frontend"]
    BE -.->|"al iniciar"| MIG["migraciones TypeORM"]
```

## 4. Flujo de subida de un archivo

El backend responde `202` cuando el archivo ya está en S3 y encolado; el
procesamiento final es asíncrono y el frontend consulta el estado hasta `READY`.

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant FE as SPA (navegador)
    participant API as Backend · API
    participant DB as PostgreSQL
    participant S3 as S3
    participant Q as SQS
    participant W as UploadWorker
    participant D as DLQ

    U->>FE: arrastra o elige un archivo
    FE->>API: POST /files/conflicts { names, folderId }
    API-->>FE: nombres que ya existen en la carpeta
    opt ya existe un archivo con ese nombre
        FE->>U: modal «Opciones de subida»
        U-->>FE: reemplazar o mantener ambos (conflict)
    end
    FE->>API: POST /files (multipart, JWT, conflict opcional)
    API->>API: guarda temporal en disco
    API->>DB: INSERT files (status PENDING)
    Note over API,DB: keep-both guarda "nombre (n).ext"
    API->>S3: PUT pending/{fileId}
    API->>DB: UPDATE status = PROCESSING
    API->>Q: SendMessage { fileId, replacesFileId? }
    API-->>FE: 202 + metadatos (PROCESSING)
    API->>API: elimina el temporal

    loop cada ~1,5 s
        FE->>API: GET /files/{id}
        API-->>FE: estado actual
    end

    W->>Q: ReceiveMessage (long polling)
    Q-->>W: { fileId, replacesFileId? }
    W->>DB: lee el archivo
    W->>S3: HEAD pending/{fileId} y valida el tamaño
    W->>S3: COPY → files/{ownerId}/{fileId}
    W->>DB: UPDATE status = READY, s3_key = ruta final
    opt reemplaza a otro archivo (misma transacción)
        W->>DB: traspasa las comparticiones y elimina el archivo anterior
        W->>S3: DELETE objeto del archivo anterior
    end
    W->>S3: DELETE pending/{fileId}
    W->>Q: DeleteMessage (ack)

    opt el procesamiento falla
        W--xQ: sin ack, SQS reintenta
        Q->>D: tras 3 recepciones, mueve a la DLQ
        W->>DB: UPDATE status = FAILED (solo si seguía PROCESSING)
    end

    opt el usuario cancela
        FE->>API: POST /files/{id}/cancel
        API->>DB: UPDATE status = CANCELLED (solo PENDING o PROCESSING)
        API->>S3: DELETE pending/{fileId}
    end
```

## 5. Flujo de vista previa y descarga

Las etiquetas `<img>`, `<video>`, `<audio>` e `<iframe>` no pueden enviar la
cabecera `Authorization`, por eso la vista previa usa una URL con un token de
propósito único.

```mermaid
sequenceDiagram
    autonumber
    participant FE as SPA
    participant API as Backend
    participant DB as PostgreSQL
    participant S3 as S3

    FE->>API: GET /files/{id}/preview (JWT de sesión)
    API->>DB: ¿tiene acceso READ? (propio o compartido)
    API-->>FE: { url: /files/{id}/stream?token=…, mimeType }
    Note over API,FE: token firmado, 15 min, solo para ese archivo

    FE->>API: GET /files/{id}/stream?token=… (Range opcional)
    API->>API: valida token y que purpose = preview
    API->>DB: vuelve a comprobar el permiso
    API->>S3: GET con Range
    API-->>FE: 200 o 206 (Content-Range)

    FE->>API: GET /files/{id}/download (JWT de sesión)
    API->>S3: GET objeto completo
    API-->>FE: attachment
```

## 6. Seguridad en el borde

```mermaid
flowchart TB
    Req["Petición HTTP"] --> CORS{"CORS<br/>origen permitido?"}
    CORS -->|"no"| X1["rechazada"]
    CORS -->|"sí"| Pub{"endpoint @Public?"}
    Pub -->|"sí: auth, health, stream"| Val
    Pub -->|"no"| JWT{"JWT Bearer<br/>válido y sin purpose?"}
    JWT -->|"no"| X2["401"]
    JWT -->|"sí"| Val["ValidationPipe<br/>whitelist + transform"]
    Val --> Perm["AccessService<br/>OWNER / EDIT / READ"]
    Perm -->|"sin acceso"| X3["404"]
    Perm -->|"permiso insuficiente"| X4["403"]
    Perm -->|"ok"| Ok["lógica del módulo"]
```

## 7. Variables de entorno relevantes

| Variable | Uso | Valor en Compose |
|---|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL | `postgresql://drive:drive@postgres:5432/drive` |
| `LOCALSTACK_ENDPOINT` | Endpoint de S3 y SQS | `http://localstack:4566` |
| `SQS_QUEUE_URL` | Cola de cargas | `http://localstack:4566/000000000000/drive-upload-queue` |
| `S3_BUCKET_NAME` | Bucket de archivos | `drive-clon-storage` |
| `JWT_SECRET` | Firma de tokens | desde `backend/.env` |
| `CORS_ORIGIN` | Orígenes permitidos | `http://localhost:5173,http://localhost:8080` |
| `MAX_UPLOAD_MB` | Tamaño máximo de subida | `500` |
| `WORKER_ENABLED` / `WORKER_DELAY_MS` | Activar el worker / pausa para demos | `true` / `0` |
| `VITE_API_URL` | URL de la API que usa la SPA (en *build*) | `http://localhost:3000` |
