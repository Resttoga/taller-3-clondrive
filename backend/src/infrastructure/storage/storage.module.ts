import { Global, Module } from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { env } from '../../config/env.js';
import { STORAGE_CONFIG, type StorageConfig } from './storage.config.js';
import { StorageService } from './storage.service.js';

// Configuración compartida para hablar con LocalStack (S3 y SQS).
const clientConfig = () => ({
  region: env.aws.region,
  endpoint: env.aws.endpoint,
  credentials: {
    accessKeyId: env.aws.accessKeyId,
    secretAccessKey: env.aws.secretAccessKey,
  },
  forcePathStyle: true, // obligatorio para S3 en LocalStack
});

@Global()
@Module({
  providers: [
    { provide: S3Client, useFactory: () => new S3Client(clientConfig()) },
    { provide: SQSClient, useFactory: () => new SQSClient(clientConfig()) },
    {
      provide: STORAGE_CONFIG,
      useFactory: (): StorageConfig => ({
        bucketName: env.aws.bucketName,
        queueUrl: env.aws.queueUrl,
      }),
    },
    StorageService,
  ],
  exports: [S3Client, SQSClient, STORAGE_CONFIG, StorageService],
})
export class StorageModule {}
