import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccessService } from '../access/access.service.js';
import {
  type Permission,
  ShareEntity,
} from '../../database/entities/share.entity.js';
import { UserEntity } from '../../database/entities/user.entity.js';
import type { CreateShareDto } from './shares.dto.js';

type Target = { fileId?: string; folderId?: string };

const shareView = (s: ShareEntity) => ({
  id: s.id,
  permission: s.permission,
  fileId: s.fileId,
  folderId: s.folderId,
  sharedWithId: s.sharedWithId,
  sharedById: s.sharedById,
  createdAt: s.createdAt,
});

@Injectable()
export class SharesService {
  constructor(
    @InjectRepository(ShareEntity) private readonly shares: Repository<ShareEntity>,
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    private readonly access: AccessService,
  ) {}

  // Solo el dueño puede compartir. Si ya estaba compartido con ese usuario,
  // se actualiza el permiso.
  async share(ownerId: string, dto: CreateShareDto) {
    const target = await this.requireOwnedTarget(ownerId, dto);

    const user = await this.users.findOneBy({ username: dto.username });
    if (!user) throw new NotFoundException(`No existe el usuario "${dto.username}"`);
    if (user.id === ownerId)
      throw new BadRequestException('No puedes compartir contigo mismo');

    await this.shares
      .createQueryBuilder()
      .insert()
      .values({
        ...target,
        permission: dto.permission,
        sharedWithId: user.id,
        sharedById: ownerId,
      })
      .orUpdate(
        ['permission'],
        target.fileId
          ? ['file_id', 'shared_with_id']
          : ['folder_id', 'shared_with_id'],
      )
      .execute();

    const share = await this.shares.findOneByOrFail({
      ...target,
      sharedWithId: user.id,
    });
    return { ...shareView(share), username: user.username };
  }

  // Con quién está compartido un archivo o carpeta (solo el dueño lo ve).
  async list(ownerId: string, query: Target) {
    const target = await this.requireOwnedTarget(ownerId, query);
    const rows = await this.shares.find({
      where: target.fileId ? { fileId: target.fileId } : { folderId: target.folderId },
      relations: { sharedWith: true },
      order: { sharedWith: { username: 'ASC' } },
    });
    return rows.map((s) => ({
      id: s.id,
      permission: s.permission,
      username: s.sharedWith.username,
      createdAt: s.createdAt,
    }));
  }

  async update(userId: string, shareId: string, permission: Permission) {
    const share = await this.find(shareId);
    if (share.sharedById !== userId)
      throw new ForbiddenException('Solo el dueño puede cambiar el permiso');
    await this.shares.update({ id: shareId }, { permission });
    return shareView(await this.shares.findOneByOrFail({ id: shareId }));
  }

  // Lo puede quitar el dueño, o quien lo recibió (para dejar de verlo).
  async remove(userId: string, shareId: string) {
    const share = await this.find(shareId);
    if (share.sharedById !== userId && share.sharedWithId !== userId)
      throw new NotFoundException('Compartición no encontrada');
    await this.shares.delete({ id: shareId });
  }

  private async find(shareId: string) {
    const share = await this.shares.findOneBy({ id: shareId });
    if (!share) throw new NotFoundException('Compartición no encontrada');
    return share;
  }

  private async requireOwnedTarget(userId: string, t: Target): Promise<Target> {
    if (!!t.fileId === !!t.folderId)
      throw new BadRequestException('Indica fileId o folderId (solo uno)');
    if (t.fileId) {
      await this.access.requireFile(userId, t.fileId, 'OWNER');
      return { fileId: t.fileId };
    }
    await this.access.requireFolder(userId, t.folderId!, 'OWNER');
    return { folderId: t.folderId };
  }
}
