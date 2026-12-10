// Única lectura de variables de entorno del backend. El resto del código
// importa `env` en lugar de usar process.env directamente.
const toNumber = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(n) ? n : fallback;
};

export const env = {
  port: toNumber(process.env.PORT, 3000),
  // Orígenes permitidos por CORS (Vite en desarrollo y Nginx).
  corsOrigins: (
    process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://localhost:8080'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgresql://drive:drive@localhost:5432/drive',
  // Sin JWT_SECRET se usa un secreto de desarrollo (AuthModule lo advierte).
  jwtSecret: process.env.JWT_SECRET,
  aws: {
    region: process.env.AWS_REGION ?? 'us-east-1',
    endpoint: process.env.LOCALSTACK_ENDPOINT ?? 'http://localhost:4566',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'test',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
    bucketName: process.env.S3_BUCKET_NAME ?? 'drive-clon-storage',
    queueUrl:
      process.env.SQS_QUEUE_URL ??
      'http://localhost:4566/000000000000/drive-upload-queue',
  },
  maxUploadMb: toNumber(process.env.MAX_UPLOAD_MB, 500),
  worker: {
    enabled: process.env.WORKER_ENABLED !== 'false',
    // Pausa durante el procesamiento, para que PROCESSING dure más en una demo.
    delayMs: toNumber(process.env.WORKER_DELAY_MS, 0),
  },
};
