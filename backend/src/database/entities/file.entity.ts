import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { FolderEntity } from './folder.entity.js';
import { UserEntity } from './user.entity.js';

// Estado de un archivo dentro del flujo de carga con cola (SQS).
//  PENDING    registro creado, el archivo aún se está subiendo
//  PROCESSING subido a S3 bajo pending/, mensaje enviado a la cola
//  READY      el worker lo validó y lo movió a su ruta final
//  FAILED     el worker no pudo procesarlo (el mensaje terminó en la DLQ)
//  CANCELLED  el usuario canceló la carga
export const FILE_STATUSES = [
  'PENDING',
  'PROCESSING',
  'READY',
  'FAILED',
  'CANCELLED',
] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

const bigintAsNumber = {
  to: (value: number) => value,
  from: (value: string | null) => (value === null ? value : Number(value)),
};

@Entity('files')
@Unique('files_s3_key_unique', ['s3Key'])
@Index('files_owner_folder_idx', ['ownerId', 'folderId'])
export class FileEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  name: string;

  @Column({ name: 'mime_type', type: 'text' })
  mimeType: string;

  @Column({ type: 'bigint', transformer: bigintAsNumber })
  size: number;

  @Column({ name: 's3_key', type: 'text' })
  s3Key: string;

  @Column({
    type: 'enum',
    enum: FILE_STATUSES,
    enumName: 'file_status',
    default: 'PENDING',
  })
  status: FileStatus;

  @Column({ name: 'owner_id', type: 'uuid' })
  ownerId: string;

  // null = archivo en la raíz del usuario
  @Column({ name: 'folder_id', type: 'uuid', nullable: true })
  folderId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'owner_id',
    foreignKeyConstraintName: 'files_owner_id_users_id_fk',
  })
  owner: Relation<UserEntity>;

  @ManyToOne(() => FolderEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({
    name: 'folder_id',
    foreignKeyConstraintName: 'files_folder_id_folders_id_fk',
  })
  folder: Relation<FolderEntity> | null;
}
