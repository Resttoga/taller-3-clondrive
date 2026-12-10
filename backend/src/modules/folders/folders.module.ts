import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { FoldersController } from './folders.controller.js';
import { FoldersService } from './folders.service.js';

@Module({
  imports: [AccessModule],
  controllers: [FoldersController],
  providers: [FoldersService],
})
export class FoldersModule {}
