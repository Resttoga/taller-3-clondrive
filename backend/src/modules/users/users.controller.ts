import { Controller, Get, Query } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CurrentUser, type AuthUser } from '../../common/auth-user.js';
import { UserEntity } from '../../database/entities/user.entity.js';

@Controller('users')
export class UsersController {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
  ) {}

  // GET /users/search?q=ab -> autocompletar al compartir
  @Get('search')
  search(@CurrentUser() user: AuthUser, @Query('q') q = '') {
    const prefix = q.trim().replace(/[%_\\]/g, '\\$&');
    if (!prefix) return [];
    return this.users
      .createQueryBuilder('u')
      .select(['u.id', 'u.username'])
      .where('u.username ILIKE :pattern', { pattern: `${prefix}%` })
      .andWhere('u.id <> :userId', { userId: user.id })
      .orderBy('u.username', 'ASC')
      .limit(10)
      .getMany();
  }
}
