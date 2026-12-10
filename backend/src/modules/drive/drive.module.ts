import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { DriveController } from './drive.controller.js';
import { DriveService } from './drive.service.js';

@Module({
  imports: [AccessModule],
  controllers: [DriveController],
  providers: [DriveService],
})
export class DriveModule {}
