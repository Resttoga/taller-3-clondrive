import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { FileEntity } from './file.entity.js';
import { FolderEntity } from './folder.entity.js';
import { UserEntity } from './user.entity.js';

// Nivel de acceso al compartir (requisito 7).
//  READ  ver y descargar
//  EDIT  además renombrar y eliminar
export const PERMISSIONS = ['READ', 'EDIT'] as const;
export type Permission = (typeof PERMISSIONS)[number];

// Un registro de compartición apunta a un archivo O a una carpeta, nunca a
// ambos. Compartir una carpeta da el mismo permiso sobre todo su contenido.
@Entity('shares')
@Check('shares_exactly_one_target', '("file_id" IS NULL) <> ("folder_id" IS NULL)')
@Index('shares_file_user_uq', ['fileId', 'sharedWithId'], { unique: true })
@Index('shares_folder_user_uq', ['folderId', 'sharedWithId'], { unique: true })
@Index('shares_shared_with_idx', ['sharedWithId'])
export class ShareEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: PERMISSIONS,
    enumName: 'permission',
    default: 'READ',
  })
  permission: Permission;

  @Column({ name: 'file_id', type: 'uuid', nullable: true })
  fileId: string | null;

  @Column({ name: 'folder_id', type: 'uuid', nullable: true })
  folderId: string | null;

  @Column({ name: 'shared_with_id', type: 'uuid' })
  sharedWithId: string;

  @Column({ name: 'shared_by_id', type: 'uuid' })
  sharedById: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => FileEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({
    name: 'file_id',
    foreignKeyConstraintName: 'shares_file_id_files_id_fk',
  })
  file: Relation<FileEntity> | null;

  @ManyToOne(() => FolderEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({
    name: 'folder_id',
    foreignKeyConstraintName: 'shares_folder_id_folders_id_fk',
  })
  folder: Relation<FolderEntity> | null;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'shared_with_id',
    foreignKeyConstraintName: 'shares_shared_with_id_users_id_fk',
  })
  sharedWith: Relation<UserEntity>;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'shared_by_id',
    foreignKeyConstraintName: 'shares_shared_by_id_users_id_fk',
  })
  sharedBy: Relation<UserEntity>;
}
