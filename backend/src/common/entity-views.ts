import type { FindOptionsSelect } from 'typeorm';
import type { FileEntity } from '../database/entities/file.entity.js';
import type { FolderEntity } from '../database/entities/folder.entity.js';

// Columnas de un archivo que se devuelven al frontend (sin la key de S3).
export const fileSelect: FindOptionsSelect<FileEntity> = {
  id: true,
  name: true,
  mimeType: true,
  size: true,
  status: true,
  ownerId: true,
  folderId: true,
  createdAt: true,
  updatedAt: true,
};

export const fileView = (f: FileEntity) => ({
  id: f.id,
  name: f.name,
  mimeType: f.mimeType,
  size: f.size,
  status: f.status,
  ownerId: f.ownerId,
  folderId: f.folderId,
  createdAt: f.createdAt,
  updatedAt: f.updatedAt,
});

export const folderView = (f: FolderEntity) => ({
  id: f.id,
  name: f.name,
  ownerId: f.ownerId,
  parentId: f.parentId,
  createdAt: f.createdAt,
  updatedAt: f.updatedAt,
});
