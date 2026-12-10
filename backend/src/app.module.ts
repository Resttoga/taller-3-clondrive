import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { StorageModule } from './infrastructure/storage/storage.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DriveModule } from './modules/drive/drive.module.js';
import { FilesModule } from './modules/files/files.module.js';
import { FoldersModule } from './modules/folders/folders.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { SharesModule } from './modules/shares/shares.module.js';
import { UploadsModule } from './modules/uploads/uploads.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    DatabaseModule,
    StorageModule,
    AuthModule,
    UsersModule,
    FoldersModule,
    FilesModule,
    SharesModule,
    DriveModule,
    UploadsModule,
    HealthModule,
  ],
})
export class AppModule {}
