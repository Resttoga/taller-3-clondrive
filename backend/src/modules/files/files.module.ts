import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';

@Module({
  imports: [AccessModule],
  controllers: [FilesController],
  providers: [FilesService],
})
export class FilesModule {}
