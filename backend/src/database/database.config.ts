import { env } from '../config/env.js';
import { FileEntity } from './entities/file.entity.js';
import { FolderEntity } from './entities/folder.entity.js';
import { ShareEntity } from './entities/share.entity.js';
import { UserEntity } from './entities/user.entity.js';
import { InitialSchema1765000000000 } from './migrations/1765000000000-initial-schema.js';

// Configuración compartida por la app (DatabaseModule) y por el CLI de
// migraciones (data-source.ts). Toda entidad o migración nueva se registra aquí.
export const entities = [UserEntity, FolderEntity, FileEntity, ShareEntity];
export const migrations = [InitialSchema1765000000000];

export const databaseUrl = env.databaseUrl;
