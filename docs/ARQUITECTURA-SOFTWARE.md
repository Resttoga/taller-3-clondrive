# Arquitectura de software

Organización interna del código de Clon Drive: capas, módulos, dependencias,
modelo de datos y reglas de negocio.

> La vista de despliegue (contenedores, puertos, S3/SQS) está en
> [ARQUITECTURA-SISTEMA.md](./ARQUITECTURA-SISTEMA.md).

## 1. Visión por capas

```mermaid
flowchart TB
    subgraph Cliente["Cliente · frontend/ (React 19 + Vite + TypeScript)"]
        UI["Páginas y componentes"]
        State["Estado de servidor<br/>TanStack Query"]
        Api["services/api<br/>axios + interceptores"]
        UI --> State --> Api
    end

    subgraph Servidor["Servidor · backend/ (NestJS 12)"]
        direction TB
        Ctrl["Controladores<br/>HTTP · DTO · validación"]
        Svc["Servicios<br/>reglas de negocio"]
        Repo["Repositorios TypeORM<br/>y consultas SQL"]
        Infra["infrastructure/storage<br/>StorageService"]
        Ctrl --> Svc
        Svc --> Repo
        Svc --> Infra
    end

    subgraph Datos["Datos y servicios externos"]
        PG[("PostgreSQL")]
        S3[("S3")]
        SQS[["SQS"]]
    end

    Api -->|"REST + JWT"| Ctrl
    Repo --> PG
    Infra --> S3
    Infra --> SQS
```

## 2. Backend

### 2.1 Estructura de carpetas

```
backend/src/
├── main.ts                   arranque: CORS, ValidationPipe, shutdown hooks
├── app.module.ts             solo importa módulos
├── config/env.ts             única lectura de variables de entorno
├── common/                   decoradores (@Public, @CurrentUser), NameDto,
│                             errores de BD y vistas de entidades
├── database/                 TypeORM: entidades, migraciones, data-source (CLI)
├── infrastructure/storage/   clientes S3/SQS, StorageService y claves de objetos
└── modules/
    ├── auth/  users/  access/  folders/  files/
    └── shares/  drive/  uploads/  health/
```

### 2.2 Mapa de módulos y dependencias

Las flechas indican «importa / usa». Los módulos de funcionalidad no dependen
entre sí; solo comparten `access` (permisos) y la infraestructura global.

```mermaid
flowchart LR
    App["AppModule"]

    subgraph Features["Módulos de funcionalidad"]
        direction TB
        Auth["AuthModule<br/>AuthService · AuthGuard (APP_GUARD)<br/>JwtModule"]
        Users["UsersModule"]
        Folders["FoldersModule"]
        Files["FilesModule"]
        Shares["SharesModule"]
        Drive["DriveModule"]
        Uploads["UploadsModule<br/>UploadWorker"]
        Health["HealthModule"]
    end

    Access["AccessModule<br/>AccessService<br/>reglas OWNER / EDIT / READ"]

    subgraph Globales["Infraestructura global"]
        direction TB
        Database["DatabaseModule<br/>TypeORM · repositorios"]
        Storage["StorageModule<br/>S3Client · SQSClient<br/>StorageService"]
    end

    Common["common/ y config/env.ts<br/>decoradores · DTO · vistas · entorno"]

    App --> Features
    App --> Globales

    Folders --> Access
    Files --> Access
    Shares --> Access
    Drive --> Access

    Access --> Database
    Features -->|"repositorios"| Database

    Folders --> Storage
    Files --> Storage
    Uploads --> Storage
    Health --> Storage

    Files -. "JwtService<br/>(token de vista previa)" .-> Auth
    Features -.-> Common
    Globales -.-> Common
```

### 2.3 Componentes por módulo

| Módulo | Componentes | Responsabilidad | Usa |
|---|---|---|---|
| `auth` | `AuthController`, `AuthService`, `AuthGuard`, `password.ts`, DTO | Registro, login, `/auth/me`. Hash de contraseñas y emisión de JWT. El guard global exige `Bearer` salvo en endpoints `@Public()`. | `UserEntity`, `JwtModule` |
| `users` | `UsersController` | Autocompletado de usuarios para compartir (`/users/search`). | `UserEntity` |
| `access` | `AccessService` | Resuelve el nivel de acceso (`OWNER`, `EDIT`, `READ`) sobre una carpeta o archivo, considerando la herencia por ancestros. Lanza 404 o 403. | `FileEntity`, `ShareEntity`, consulta recursiva |
| `folders` | `FoldersController`, `FoldersService`, DTO | Crear, renombrar y borrar carpetas (borrado en cascada, incluidos objetos de S3). | `AccessService`, `StorageService`, `FolderEntity` |
| `files` | `FilesController`, `FilesService` | Subida (con resolución de nombres repetidos: reemplazar o mantener ambos), detalle, descarga, vista previa con `Range`, renombrar, cancelar y borrar. | `AccessService`, `StorageService`, `JwtService`, `FileEntity` |
| `shares` | `SharesController`, `SharesService`, DTO | Compartir archivos y carpetas por `username`, con *upsert* de permiso. | `AccessService`, `ShareEntity`, `UserEntity` |
| `drive` | `DriveController`, `DriveService` | Listado de raíz y carpetas, «compartido conmigo» y búsqueda por nombre. | `AccessService`, repositorios, SQL recursivo |
| `uploads` | `UploadWorker` | Consume SQS, valida en S3, mueve `pending/` → `files/`, marca `READY` o `FAILED` y, si la subida reemplaza a otro archivo, traspasa sus comparticiones y lo elimina en la misma transacción. | `StorageService`, `SQSClient`, `FileEntity`, `ShareEntity` |
| `health` | `HealthController` | Comprueba PostgreSQL, bucket y cola (`/health`). | `DataSource`, `S3Client`, `SQSClient` |

### 2.4 Endpoints

| Módulo | Método y ruta | Acceso |
|---|---|---|
| auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | público, público, JWT |
| users | `GET /users/search?q=` | JWT |
| drive | `GET /drive[?folderId=]`, `GET /drive/shared`, `GET /drive/search?q=` | JWT · READ |
| folders | `POST /folders`, `PATCH /folders/:id`, `DELETE /folders/:id` | JWT · dueño (crear) / EDIT |
| files | `POST /files`, `POST /files/conflicts`, `GET /files/:id`, `GET /files/:id/download`, `GET /files/:id/preview` | JWT · READ (subir y comprobar nombres: dueño) |
| files | `GET /files/:id/stream?token=` | público con token de vista previa |
| files | `PATCH /files/:id`, `DELETE /files/:id`, `POST /files/:id/cancel` | JWT · EDIT / EDIT / dueño |
| shares | `POST /shares`, `GET /shares`, `PATCH /shares/:id`, `DELETE /shares/:id` | JWT · dueño (el receptor puede quitar el suyo) |
| health | `GET /health` | público |

### 2.5 Ciclo de una petición

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente
    participant G as AuthGuard (global)
    participant P as ValidationPipe
    participant K as Controller
    participant S as Service
    participant A as AccessService
    participant R as Repositorio TypeORM

    C->>G: petición + Authorization: Bearer
    G->>G: ¿@Public? · verifica JWT · req.user
    G->>P: continúa
    P->>K: DTO validado (whitelist + transform)
    K->>S: método(user.id, datos)
    S->>A: requireFolder / requireFile(userId, id, nivel)
    A->>R: consulta ancestros y comparticiones
    R-->>A: filas
    A-->>S: access o 404 / 403
    S->>R: operación de datos
    R-->>S: entidades
    S-->>K: vista plana (sin s3_key)
    K-->>C: JSON
```

## 3. Modelo de datos

```mermaid
erDiagram
    USERS {
        uuid id PK
        text username UK
        text password_hash
        timestamptz created_at
    }
    FOLDERS {
        uuid id PK
        text name
        uuid owner_id FK
        uuid parent_id FK "null = raíz del usuario"
        timestamptz created_at
        timestamptz updated_at
    }
    FILES {
        uuid id PK
        text name
        text mime_type
        bigint size
        text s3_key UK
        file_status status
        uuid owner_id FK
        uuid folder_id FK "null = raíz del usuario"
        timestamptz created_at
        timestamptz updated_at
    }
    SHARES {
        uuid id PK
        permission permission "READ o EDIT"
        uuid file_id FK "uno u otro, nunca ambos"
        uuid folder_id FK "uno u otro, nunca ambos"
        uuid shared_with_id FK
        uuid shared_by_id FK
        timestamptz created_at
    }

    USERS ||--o{ FOLDERS : "es dueño de"
    USERS ||--o{ FILES : "es dueño de"
    FOLDERS ||--o{ FOLDERS : "contiene (parent_id)"
    FOLDERS ||--o{ FILES : "contiene"
    USERS ||--o{ SHARES : "recibe (shared_with_id)"
    USERS ||--o{ SHARES : "otorga (shared_by_id)"
    FILES |o--o{ SHARES : "se comparte"
    FOLDERS |o--o{ SHARES : "se comparte"
```

Reglas del esquema:

- `ON DELETE CASCADE` en todas las claves foráneas: borrar una carpeta elimina
  subcarpetas, archivos y comparticiones.
- `folders (owner_id, parent_id, name)` es único con `NULLS NOT DISTINCT`, por lo
  que el nombre tampoco se repite en la raíz.
- `shares` tiene `CHECK ((file_id IS NULL) <> (folder_id IS NULL))` e índices
  únicos `(file_id, shared_with_id)` y `(folder_id, shared_with_id)`.
- Las migraciones viven en `database/migrations/` y se aplican al arrancar.

### Estados de un archivo

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /files registra el archivo
    PENDING --> PROCESSING : subido a S3 y mensaje en SQS
    PENDING --> [*] : falla la subida y se borra el registro
    PENDING --> CANCELLED : el dueño cancela
    PROCESSING --> READY : el worker valida y mueve el objeto
    PROCESSING --> FAILED : 3 intentos fallidos (DLQ)
    PROCESSING --> CANCELLED : el dueño cancela
    READY --> [*] : se elimina
    FAILED --> [*] : se elimina
    CANCELLED --> [*] : se elimina
```

## 4. Modelo de permisos

Cada petición sobre una carpeta o archivo se resuelve con `AccessService`:

```mermaid
flowchart TD
    Start(["requireFolder / requireFile<br/>(userId, id, nivel necesario)"]) --> Kind{"¿qué es?"}

    Kind -->|"carpeta"| Chain["Consulta recursiva:<br/>carpeta + todos sus ancestros<br/>con el permiso compartido en cada una"]
    Chain --> Exists{"¿existe?"}
    Exists -->|"no"| NF["404"]
    Exists -->|"sí"| OwnF{"¿el usuario es<br/>dueño de la raíz?"}
    OwnF -->|"sí"| Owner(["OWNER"])
    OwnF -->|"no"| BestF["Mejor permiso<br/>entre toda la cadena"]

    Kind -->|"archivo"| LoadF["Carga el archivo"]
    LoadF --> OwnFile{"¿es el dueño?"}
    OwnFile -->|"sí"| Owner
    OwnFile -->|"no"| Direct["Permiso compartido<br/>directamente sobre el archivo"]
    Direct --> InFolder{"¿está dentro<br/>de una carpeta?"}
    InFolder -->|"sí"| Merge["best(directo, permiso de la carpeta)"]
    InFolder -->|"no"| Level
    Merge --> Level
    BestF --> Level{"¿nivel alcanzado?"}

    Level -->|"ninguno"| NF
    Level -->|"menor al necesario"| Forbidden["403"]
    Level -->|"suficiente"| Allowed(["permitido"])
    Owner --> Allowed
```

| Nivel | Puede |
|---|---|
| `READ` | Ver, descargar y previsualizar |
| `EDIT` | Lo anterior, más renombrar y eliminar |
| `OWNER` | Todo: subir, crear subcarpetas, compartir y cancelar cargas |

Compartir una carpeta concede el mismo permiso sobre todo su contenido; si un
usuario tiene varios, prevalece el mejor (`EDIT` > `READ`).

## 5. Frontend

### 5.1 Estructura

```
frontend/src/
├── main.tsx · App.tsx
├── app/                providers (React Query, tema, router, auth) y query-keys
├── components/
│   ├── layout/         AppShell, Sidebar, SearchBox, ThemeToggle, DriveLogo
│   └── ui/             Button, Card, Input, AlertDialog, StatusState
├── features/
│   ├── auth/           contexto de sesión, página de acceso, guardas de ruta, token
│   ├── drive/          explorador, diálogos, consultas y operaciones
│   └── uploads/        gestor de cargas, panel y zona de arrastre
├── services/api/       cliente axios y un módulo por recurso
├── types/              contratos de la API y de cargas
└── lib/ · styles/      utilidades y estilos globales (Tailwind 4)
```

### 5.2 Componentes y flujo de datos

```mermaid
flowchart TB
    Main["main.tsx"] --> Providers

    subgraph Providers["AppProviders"]
        direction TB
        Theme["ThemeProvider<br/>(next-themes)"] --> RQ["QueryClientProvider<br/>(TanStack Query)"]
        RQ --> Router["BrowserRouter"] --> AuthCtx["AuthProvider<br/>sesión y token"]
    end

    AuthCtx --> AppRouter["AppRouter"]

    AppRouter --> Public["PublicOnlyRoute"]
    AppRouter --> Protected["ProtectedRoute"]
    Public --> AuthPage["AuthPage<br/>login · registro"]
    Protected --> Shell["AppShell<br/>Sidebar · SearchBox · ThemeToggle"]

    Shell --> UploadProv["UploadProvider<br/>cola local · 3 cargas simultáneas<br/>polling del estado · cancelación"]
    Shell --> DrivePage["DrivePage<br/>/drive"]
    Shell --> SharedPage["SharedPage<br/>/drive/shared"]
    Shell --> SearchPage["SearchPage<br/>/drive/search"]

    DrivePage --> Explorer["DriveExplorer<br/>listado · selección · miniaturas"]
    SharedPage --> Explorer
    SearchPage --> Explorer
    Explorer --> Dialogs["Diálogos y menús<br/>nombre · compartir · eliminar<br/>vista previa · acciones del ítem"]
    UploadProv --> UploadUI["UploadDropZone · UploadPanel"]

    Explorer --> Queries["drive-queries / drive-operations<br/>useQuery · useMutation"]
    Dialogs --> Queries
    UploadProv --> ApiLayer
    Queries --> ApiLayer

    subgraph ApiLayer["services/api"]
        direction LR
        authApi & driveApi & filesApi & foldersApi & sharesApi & usersApi
    end

    ApiLayer --> Client["apiClient (axios)<br/>añade Bearer · normaliza errores<br/>401 → cierra sesión"]
    Client -->|"REST"| Backend[("Backend NestJS")]
    AuthCtx -. "token-storage" .-> Client
```

### 5.3 Decisiones de diseño del frontend

| Aspecto | Decisión |
|---|---|
| Estado de servidor | TanStack Query con claves centralizadas en `app/query-keys.ts`; las mutaciones invalidan los listados afectados. |
| Sesión | JWT guardado por `token-storage`; un interceptor lo adjunta y, ante un `401` con token, emite `auth:unauthorized` para cerrar la sesión. |
| Cargas | `UploadProvider` vive en el layout autenticado: sobrevive a la navegación, limita la concurrencia a 3, informa el progreso HTTP y sigue el procesamiento en SQS por *polling* con *backoff*. Antes de subir consulta `POST /files/conflicts` y, por cada nombre repetido, muestra el modal «Opciones de subida» (reemplazar o mantener ambos). |
| Listado | Las columnas Nombre y Fecha de modificación ordenan en ascendente o descendente (por defecto, nombre ascendente; las carpetas siempre primero). Los menús de filtro (Tipo, Personas, Modificado) son desplegables propios, y un archivo en procesamiento se muestra con transparencia hasta quedar `READY`. |
| Vista previa | Pide `/files/:id/preview` y usa la URL con token temporal en `<img>`, `<video>`, `<audio>` o `<iframe>`. |
| UI | Componentes propios sobre Radix (`alert-dialog`, `slot`), Tailwind 4 y `lucide-react`; tema claro, oscuro o del sistema. |
