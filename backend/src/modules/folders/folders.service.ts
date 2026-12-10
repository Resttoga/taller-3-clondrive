import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AccessService } from '../access/access.service.js';
import { isUniqueViolation } from '../../common/db-errors.js';
import { FolderEntity } from '../../database/entities/folder.entity.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';

const DUPLICATE = 'Ya existe una carpeta con ese nombre en esta ubicación';

@Injectable()
export class FoldersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(FolderEntity) private readonly folders: Repository<FolderEntity>,
    private readonly access: AccessService,
    private readonly storage: StorageService,
  ) {}

  async create(userId: string, name: string, parentId?: string) {
    if (parentId) await this.access.requireFolder(userId, parentId, 'OWNER');
    try {
      return await this.folders.save(
        this.folders.create({ name, ownerId: userId, parentId: parentId ?? null }),
      );
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(DUPLICATE);
      throw e;
    }
  }

  async rename(userId: string, folderId: string, name: string) {
    await this.access.requireFolder(userId, folderId, 'EDIT');
    try {
      await this.folders.update({ id: folderId }, { name });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(DUPLICATE);
      throw e;
    }
    return this.folders.findOneByOrFail({ id: folderId });
  }

  async remove(userId: string, folderId: string) {
    await this.access.requireFolder(userId, folderId, 'EDIT');
    const rows: { s3_key: string }[] = await this.dataSource.query(
      `WITH RECURSIVE tree AS (
        SELECT id FROM folders WHERE id = $1
        UNION ALL
        SELECT f.id FROM folders f JOIN tree ON f.parent_id = tree.id
      )
      SELECT s3_key FROM files WHERE folder_id IN (SELECT id FROM tree)`,
      [folderId],
    );
    await this.storage.deleteMany(rows.map((r) => r.s3_key));
    // ON DELETE CASCADE elimina subcarpetas, archivos y comparticiones.
    await this.folders.delete({ id: folderId });
  }
}
