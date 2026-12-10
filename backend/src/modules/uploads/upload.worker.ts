import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
  type Message,
} from '@aws-sdk/client-sqs';
import { setTimeout as sleep } from 'node:timers/promises';
import { DataSource, Repository } from 'typeorm';
import { env } from '../../config/env.js';
import { FileEntity } from '../../database/entities/file.entity.js';
import { ShareEntity } from '../../database/entities/share.entity.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import {
  STORAGE_CONFIG,
  type StorageConfig,
} from '../../infrastructure/storage/storage.config.js';
import { finalKey, pendingKey } from '../../infrastructure/storage/storage-keys.js';

const MAX_RECEIVES = 3; // igual que maxReceiveCount de la DLQ en Terraform

// Paso 2 del flujo de carga: consume la cola SQS y, por cada archivo,
// verifica que llegó completo a S3, lo mueve de pending/ a files/<dueño>/
// y lo marca READY. Si falla 3 veces queda FAILED y el mensaje pasa a la DLQ.
@Injectable()
export class UploadWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(UploadWorker.name);
  private running = false;
  private loop?: Promise<void>;
  private readonly delayMs = env.worker.delayMs;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(FileEntity) private readonly files: Repository<FileEntity>,
    @Inject(SQSClient) private readonly sqs: SQSClient,
    @Inject(STORAGE_CONFIG) private readonly cfg: StorageConfig,
    private readonly storage: StorageService,
  ) {}

  onApplicationBootstrap() {
    if (!env.worker.enabled) return;
    this.running = true;
    this.loop = this.poll();
    this.logger.log('Worker de cargas escuchando la cola SQS');
  }

  async onApplicationShutdown() {
    this.running = false;
    await this.loop;
  }

  private async poll() {
    while (this.running) {
      try {
        const res = await this.sqs.send(
          new ReceiveMessageCommand({
            QueueUrl: this.cfg.queueUrl,
            MaxNumberOfMessages: 5,
            WaitTimeSeconds: 5,
            MessageSystemAttributeNames: ['ApproximateReceiveCount'],
          }),
        );
        for (const msg of res.Messages ?? []) await this.handle(msg);
      } catch (e) {
        this.logger.error(`Error leyendo la cola: ${e}`);
        await sleep(5000);
      }
    }
  }

  private async handle(msg: Message) {
    const receives = Number(msg.Attributes?.ApproximateReceiveCount ?? 1);
    let fileId: string | undefined;
    try {
      const body = JSON.parse(msg.Body ?? '{}') as { fileId?: string; replacesFileId?: string };
      fileId = body.fileId;
      if (fileId) await this.process(fileId, body.replacesFileId);
      await this.ack(msg);
    } catch (e) {
      this.logger.error(`Falló el archivo ${fileId} (intento ${receives}): ${e}`);
      // Sin ack: SQS lo reintenta. Al último intento se marca FAILED.
      if (fileId && receives >= MAX_RECEIVES)
        await this.files
          .update({ id: fileId, status: 'PROCESSING' }, { status: 'FAILED' })
          .catch(() => undefined);
    }
  }

  // `replacesFileId`: la subida reemplaza a otro archivo (ver FilesService.upload).
  private async process(fileId: string, replacesFileId?: string) {
    const file = await this.files.findOneBy({ id: fileId });
    // Eliminado o cancelado mientras esperaba en la cola: solo limpiar.
    if (!file || file.status !== 'PROCESSING') {
      await this.storage.delete(pendingKey(fileId)).catch(() => undefined);
      return;
    }

    if (this.delayMs > 0) await sleep(this.delayMs); // para la demo

    let head;
    try {
      head = await this.storage.head(pendingKey(fileId));
    } catch (e) {
      // Si lo cancelaron durante la espera, el objeto ya no existe: no es error.
      if (!(await this.stillProcessing(fileId))) return;
      throw e;
    }
    if (head.ContentLength !== file.size)
      throw new Error(
        `Tamaño en S3 (${head.ContentLength}) distinto al esperado (${file.size})`,
      );

    const target = finalKey(file.ownerId, fileId);
    await this.storage.copy(pendingKey(fileId), target);

    // Marcar READY y, si es un reemplazo, traspasar las comparticiones y eliminar
    // el archivo anterior, todo en una sola transacción.
    let replacedKey: string | undefined;
    const done = await this.dataSource.transaction(async (manager) => {
      const updated = await manager.update(
        FileEntity,
        { id: fileId, status: 'PROCESSING' },
        { status: 'READY', s3Key: target },
      );
      if (!updated.affected) return false;
      if (replacesFileId) {
        const previous = await manager.findOneBy(FileEntity, {
          id: replacesFileId,
          ownerId: file.ownerId,
        });
        if (previous) {
          await manager.update(ShareEntity, { fileId: previous.id }, { fileId });
          await manager.delete(FileEntity, { id: previous.id });
          replacedKey = previous.s3Key;
        }
      }
      return true;
    });
    await this.storage.delete(pendingKey(fileId));

    // Lo cancelaron o borraron justo mientras se copiaba.
    if (!done) {
      await this.storage.delete(target);
      return;
    }
    if (replacedKey && replacedKey !== target)
      await this.storage.delete(replacedKey).catch((e) =>
        this.logger.warn(`No se pudo borrar el archivo reemplazado ${replacedKey}: ${e}`),
      );
    this.logger.log(`Archivo listo: ${file.name} (${fileId})`);
  }

  private async stillProcessing(fileId: string) {
    const row = await this.files.findOne({
      select: { status: true },
      where: { id: fileId },
    });
    return row?.status === 'PROCESSING';
  }

  private ack(msg: Message) {
    return this.sqs.send(
      new DeleteMessageCommand({
        QueueUrl: this.cfg.queueUrl,
        ReceiptHandle: msg.ReceiptHandle,
      }),
    );
  }
}
