import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module.js';
import { SharesController } from './shares.controller.js';
import { SharesService } from './shares.service.js';

@Module({
  imports: [AccessModule],
  controllers: [SharesController],
  providers: [SharesService],
})
export class SharesModule {}
