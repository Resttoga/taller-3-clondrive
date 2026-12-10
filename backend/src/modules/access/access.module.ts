import { Module } from '@nestjs/common';
import { AccessService } from './access.service.js';

// Reglas de permisos (dueño / EDIT / READ). Los módulos que las necesitan
// importan AccessModule.
@Module({ providers: [AccessService], exports: [AccessService] })
export class AccessModule {}
