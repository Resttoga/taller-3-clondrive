import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { GetQueueAttributesCommand, SQSClient } from '@aws-sdk/client-sqs';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { STORAGE_CONFIG, type StorageConfig } from '../../infrastructure/storage/storage.config.js';
import { Public } from '../../common/auth-user.js';

// GET /health: confirma que el backend llega a PostgreSQL, al bucket y a la cola.
@Public()
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(S3Client) private readonly s3: S3Client,
    @Inject(SQSClient) private readonly sqs: SQSClient,
    @Inject(STORAGE_CONFIG) private readonly aws: StorageConfig,
  ) {}

  @Get()
  async check() {
    const checks = {
      database: await this.probe(() => this.dataSource.query('select 1')),
      s3: await this.probe(() =>
        this.s3.send(new HeadBucketCommand({ Bucket: this.aws.bucketName })),
      ),
      sqs: await this.probe(() =>
        this.sqs.send(
          new GetQueueAttributesCommand({
            QueueUrl: this.aws.queueUrl,
            AttributeNames: ['QueueArn'],
          }),
        ),
      ),
    };
    const ok = Object.values(checks).every((c) => c === 'ok');
    if (!ok) throw new ServiceUnavailableException({ status: 'error', checks });
    return { status: 'ok', checks };
  }

  private async probe(fn: () => Promise<unknown>): Promise<string> {
    try {
      await fn();
      return 'ok';
    } catch (e) {
      return e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : 'error';
    }
  }
}
