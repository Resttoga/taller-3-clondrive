import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import { fileSelect, fileView, folderView } from '../../common/entity-views.js';
import { FileEntity } from '../../database/entities/file.entity.js';
import { FolderEntity } from '../../database/entities/folder.entity.js';
import { ShareEntity } from '../../database/entities/share.entity.js';
import { AccessService } from '../access/access.service.js';

// Carpetas accesibles por compartición (y todas sus subcarpetas), con el
// mejor permiso que el usuario ($1) tenga sobre cada una.
const SHARED_TREE = `
  WITH RECURSIVE acc AS (
    SELECT f.id, s.permission::text AS perm
    FROM shares s JOIN folders f ON f.id = s.folder_id
    WHERE s.shared_with_id = $1
    UNION ALL
    SELECT c.id, acc.perm FROM folders c JOIN acc ON c.parent_id = acc.id
  ),
  acc_best AS (
    SELECT id, CASE WHEN bool_or(perm = 'EDIT') THEN 'EDIT' ELSE 'READ' END AS perm
    FROM acc GROUP BY id
  )`;

@Injectable()
export class DriveService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(FolderEntity) private readonly folders: Repository<FolderEntity>,
    @InjectRepository(FileEntity) private readonly files: Repository<FileEntity>,
    @InjectRepository(ShareEntity) private readonly shares: Repository<ShareEntity>,
    private readonly access: AccessService,
  ) {}

  async list(userId: string, folderId?: string) {
    if (!folderId) {
      return {
        folder: null,
        access: 'OWNER' as const,
        breadcrumb: [],
        folders: await this.folders.find({
          where: { ownerId: userId, parentId: IsNull() },
          order: { name: 'ASC' },
        }),
        files: await this.files.find({
          select: fileSelect,
          where: { ownerId: userId, folderId: IsNull(), status: Not('CANCELLED') },
          order: { name: 'ASC' },
        }),
      };
    }

    const { access, breadcrumb } = await this.access.requireFolder(
      userId,
      folderId,
      'READ',
    );
    const folder = await this.folders.findOneBy({ id: folderId });
    return {
      folder,
      access,
      breadcrumb,
      folders: await this.folders.find({
        where: { parentId: folderId },
        order: { name: 'ASC' },
      }),
      files: await this.files.find({
        select: fileSelect,
        where: {
          folderId,
          status: access === 'OWNER' ? Not('CANCELLED') : 'READY',
        },
        order: { name: 'ASC' },
      }),
    };
  }

  async sharedWithMe(userId: string) {
    const sharedFolders = await this.shares.find({
      where: { sharedWithId: userId, folderId: Not(IsNull()) },
      relations: { folder: { owner: true } },
      order: { folder: { name: 'ASC' } },
    });

    const sharedFiles = await this.shares.find({
      where: { sharedWithId: userId, fileId: Not(IsNull()), file: { status: 'READY' } },
      relations: { file: { owner: true } },
      order: { file: { name: 'ASC' } },
    });

    return {
      folders: sharedFolders.map((s) => ({
        ...folderView(s.folder!),
        permission: s.permission,
        ownerUsername: s.folder!.owner.username,
      })),
      files: sharedFiles.map((s) => ({
        ...fileView(s.file!),
        permission: s.permission,
        ownerUsername: s.file!.owner.username,
      })),
    };
  }

  async search(userId: string, q: string) {
    const term = q.trim();
    if (!term) return { folders: [], files: [] };
    const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;

    const folderRows: SearchFolderRow[] = await this.dataSource.query(
      `${SHARED_TREE}
      SELECT f.id, f.name, f.owner_id, f.parent_id, f.created_at, f.updated_at,
             u.username AS owner_username,
             CASE WHEN f.owner_id = $1 THEN 'OWNER' ELSE ab.perm END AS access
      FROM folders f
      JOIN users u ON u.id = f.owner_id
      LEFT JOIN acc_best ab ON ab.id = f.id
      WHERE (f.owner_id = $1 OR ab.id IS NOT NULL)
        AND f.name ILIKE $2
      ORDER BY f.name
      LIMIT 50`,
      [userId, pattern],
    );

    const fileRows: SearchFileRow[] = await this.dataSource.query(
      `${SHARED_TREE}
      SELECT fi.id, fi.name, fi.mime_type, fi.size, fi.status, fi.owner_id, fi.folder_id,
             fi.created_at, fi.updated_at, u.username AS owner_username,
             CASE
               WHEN fi.owner_id = $1 THEN 'OWNER'
               WHEN ds.permission = 'EDIT' OR ab.perm = 'EDIT' THEN 'EDIT'
               ELSE 'READ'
             END AS access
      FROM files fi
      JOIN users u ON u.id = fi.owner_id
      LEFT JOIN shares ds ON ds.file_id = fi.id AND ds.shared_with_id = $1
      LEFT JOIN acc_best ab ON ab.id = fi.folder_id
      WHERE (fi.owner_id = $1 OR ds.id IS NOT NULL OR ab.id IS NOT NULL)
        AND fi.name ILIKE $2
        AND (fi.status = 'READY' OR (fi.owner_id = $1 AND fi.status <> 'CANCELLED'))
      ORDER BY fi.name
      LIMIT 50`,
      [userId, pattern],
    );

    const owner = (r: { owner_id: string; owner_username: string }) =>
      r.owner_id === userId ? {} : { ownerUsername: r.owner_username };
    return {
      folders: folderRows.map((r) => ({
        id: r.id,
        name: r.name,
        ownerId: r.owner_id,
        parentId: r.parent_id,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        access: r.access,
        ...owner(r),
      })),
      files: fileRows.map((r) => ({
        id: r.id,
        name: r.name,
        mimeType: r.mime_type,
        size: Number(r.size),
        status: r.status,
        ownerId: r.owner_id,
        folderId: r.folder_id,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        access: r.access,
        ...owner(r),
      })),
    };
  }
}

type Access = 'OWNER' | 'EDIT' | 'READ';
interface SearchFolderRow {
  id: string;
  name: string;
  owner_id: string;
  parent_id: string | null;
  created_at: Date;
  updated_at: Date;
  owner_username: string;
  access: Access;
}
interface SearchFileRow {
  id: string;
  name: string;
  mime_type: string;
  size: string | number;
  status: string;
  owner_id: string;
  folder_id: string | null;
  created_at: Date;
  updated_at: Date;
  owner_username: string;
  access: Access;
}
