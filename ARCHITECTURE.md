# Arquitectura de Clon Drive

## Diagrama de arquitectura

```mermaid
flowchart LR
    Browser["Navegador"]
    Frontend["Frontend React"]
    Nginx["Nginx<br/>sirve frontend y proxy /api"]
    Backend["Backend NestJS<br/>API + UploadWorker"]
    Postgres[("PostgreSQL<br/>usuarios y metadatos")]
    LocalStack["LocalStack<br/>emula servicios AWS"]
    S3[("S3<br/>archivos")]
    Queue[["SQS<br/>drive-upload-queue"]]
    DLQ[["SQS DLQ<br/>drive-upload-queue-dlq"]]
    Terraform["Terraform<br/>aprovisiona bucket y colas"]

    Browser -->|"Carga la aplicación :8080"| Nginx
    Nginx --> Frontend
    Browser -->|"API :3000 (VITE_API_URL)"| Backend
    Nginx -.->|"/api/* cuando se usa la ruta del mismo origen"| Backend

    Backend --> Postgres
    Backend -->|"sube, verifica y mueve objetos"| S3
    Backend -->|"publica fileId"| Queue
    Backend -->|"worker recibe y procesa"| Queue
    Queue -->|"tras 3 recepciones fallidas"| DLQ

    LocalStack --- S3
    LocalStack --- Queue
    LocalStack --- DLQ
    Terraform -->|"crea bucket y colas"| LocalStack
```

### Componentes

- **Frontend y Nginx:** Nginx sirve la aplicación web en el puerto `8080`. En producción, el frontend configura la API en `http://localhost:3000`; además, Nginx reenvía `/api/*` al backend para operaciones que requieren una URL del mismo origen.
- **Backend:** API NestJS en el puerto `3000`. El worker SQS se ejecuta dentro del mismo proceso del backend; no es otro contenedor.
- **PostgreSQL:** persiste usuarios, permisos y metadatos de archivos. El contenido de los archivos se almacena en S3.
- **LocalStack:** emula S3 y SQS localmente. Terraform crea el bucket y las colas al iniciar el entorno.
- **SQS principal:** cola de trabajo `drive-upload-queue`.
- **DLQ:** cola de mensajes fallidos `drive-upload-queue-dlq`. SQS deriva allí los mensajes que alcanzan el máximo de recepciones configurado; no los vuelve a procesar automáticamente.

## Flujo al subir un archivo

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario / navegador
    participant N as Nginx
    participant B as Backend NestJS
    participant DB as PostgreSQL
    participant S3 as S3 (LocalStack)
    participant Q as SQS principal
    participant W as UploadWorker (backend)
    participant D as DLQ

    U->>B: POST /files (multipart/form-data)
    Note over U,B: El navegador llama la API en el puerto 3000.<br/>La ruta /api del mismo origen también puede pasar por Nginx.
    B->>B: Guarda temporalmente el archivo en disco
    B->>DB: Inserta metadatos con estado PENDING
    B->>S3: Sube el archivo a pending/{fileId}
    B->>DB: Cambia estado a PROCESSING
    B->>Q: Publica mensaje { fileId }
    B-->>U: Responde con metadatos del archivo
    B->>B: Elimina el archivo temporal local

    loop Long polling mientras el worker está activo
        W->>Q: ReceiveMessage
        Q-->>W: Mensaje con fileId
        W->>S3: Verifica pending/{fileId} y su tamaño
        W->>S3: Copia a files/{ownerId}/{fileId}
        W->>DB: Cambia estado a READY y guarda la clave final
        W->>S3: Elimina pending/{fileId}
        W->>Q: DeleteMessage (acknowledge)
    end

    opt El procesamiento falla repetidamente
        W-->>Q: No elimina el mensaje; SQS podrá reintentarlo
        Q->>Q: Incrementa ApproximateReceiveCount
        Q->>D: Después del máximo de 3 recepciones, redrive a DLQ
        W->>DB: Marca FAILED al alcanzar el último intento
    end
```

### Estados y visibilidad del mensaje

1. **`PENDING`:** se registraron los metadatos mientras se prepara la subida.
2. **`PROCESSING`:** el objeto temporal está en S3 y se publicó el mensaje en SQS.
3. **`READY`:** el worker terminó la verificación y guardó el objeto en su ubicación final.
4. **`FAILED`:** se agotaron los intentos de procesamiento.

El worker recibe y elimina rápidamente los mensajes que procesa con éxito, por eso la cola puede verse vacía. Mientras procesa un mensaje, este normalmente está **en vuelo**, no disponible para otra recepción. Para inspeccionar mensajes disponibles en la cola principal, se puede detener temporalmente el worker con `WORKER_ENABLED=false`; tras reiniciar el backend, los mensajes pendientes volverán a procesarse.

`WORKER_DELAY_MS` añade una pausa durante el procesamiento para que `PROCESSING` dure más en una demo. No mantiene el mensaje como disponible: una vez recibido, sigue estando en vuelo.

## Persistencia local

Compose monta `./volume` en LocalStack y un volumen `pgdata` en PostgreSQL. Reiniciar los contenedores no equivale a borrar esos datos; la persistencia de LocalStack está habilitada por defecto con `PERSISTENCE=1`.
