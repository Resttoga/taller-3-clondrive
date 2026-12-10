import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserEntity } from '../../database/entities/user.entity.js';
import { isUniqueViolation } from '../../common/db-errors.js';
import type { AuthUser } from '../../common/auth-user.js';
import { hashPassword, verifyPassword } from './password.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    private readonly jwt: JwtService,
  ) {}

  async register(username: string, password: string) {
    try {
      const user = await this.users.save(
        this.users.create({ username, passwordHash: await hashPassword(password) }),
      );
      return this.session({ id: user.id, username: user.username });
    } catch (e) {
      if (isUniqueViolation(e))
        throw new ConflictException('Ese nombre de usuario ya existe');
      throw e;
    }
  }

  async login(username: string, password: string) {
    const user = await this.users.findOneBy({ username });
    if (!user || !(await verifyPassword(password, user.passwordHash)))
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    return this.session({ id: user.id, username: user.username });
  }

  private async session(user: AuthUser) {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      username: user.username,
    });
    return { accessToken, user };
  }
}
