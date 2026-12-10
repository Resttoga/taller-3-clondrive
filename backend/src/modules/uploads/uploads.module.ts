import { Module } from '@nestjs/common';
import { UploadWorker } from './upload.worker.js';

// Consumidor de la cola SQS: segundo paso del flujo de carga de archivos.
@Module({ providers: [UploadWorker] })
export class UploadsModule {}
