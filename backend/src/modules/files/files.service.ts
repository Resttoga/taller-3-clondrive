import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { In, IsNull, Like, Not, Repository } from 'typeorm';
import { fileSelect, fileView } from '../../common/entity-views.js';
import { FileEntity } from '../../database/entities/file.entity.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { pendingKey } from '../../infrastructure/storage/storage-keys.js';
import { AccessService } from '../access/access.service.js';
import type { UploadConflict } from './files.dto.js';

export interface UploadedTmpFile {
  path: string;
  originalname: string;
  mimetype: string;
  size: number;
}

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @InjectRepository(FileEntity) private readonly files: Repository<FileEntity>,
    private readonly access: AccessService,
    private readonly storage: StorageService,
    private readonly jwt: JwtService,
  ) {}

  // Nombres (de los indicados) que ya existen en la carpeta del usuario; sirve
  // para preguntar antes de subir si se reemplaza o se conservan ambos.
  async conflicts(userId: string, names: string[], folderId?: string) {
    if (folderId) await this.access.requireFolder(userId, folderId, 'OWNER');
    if (names.length === 0) return [];
    const rows = await this.files.find({
      select: { name: true },
      where: { ownerId: userId, folderId: folderId ?? IsNull(), name: In(names), status: Not('CANCELLED') },
    });
    return [...new Set(rows.map((row) => row.name))];
  }

  // Paso 1 del flujo de carga (el paso 2 lo hace UploadWorker):
  //  - registra el archivo en la BD (PENDING)
  //  - lo sube a S3 bajo pending/<id>
  //  - lo marca PROCESSING y publica un mensaje en la cola SQS
  // Si ya hay un archivo con ese nombre en la carpeta hay que indicar `conflict`:
  //  - replace: el worker, al terminar, traspasa las comparticiones del archivo
  //    anterior al nuevo y lo elimina. Hasta entonces el anterior sigue intacto,
  //    así que cancelar o un fallo no lo pierden.
  //  - keep-both: se guarda como "nombre (n).ext".
  async upload(userId: string, tmp: UploadedTmpFile, folderId?: string, conflict?: UploadConflict) {
    try {
      if (folderId) await this.access.requireFolder(userId, folderId, 'OWNER');

      const id = randomUUID();
      const requested = decodeName(tmp.originalname);
      const existing = await this.findByName(userId, folderId, requested);
      let name = requested;
      let replacesFileId: string | undefined;
      if (existing) {
        if (conflict === 'replace') replacesFileId = existing.id;
        else if (conflict === 'keep-both') name = await this.availableName(userId, folderId, requested);
        else
          throw new ConflictException({
            statusCode: 409,
            error: 'Conflict',
            code: 'FILE_EXISTS',
            message: `Ya existe un archivo llamado "${requested}" en esta ubicación`,
          });
      }

      const mimeType = tmp.mimetype || 'application/octet-stream';
      await this.files.insert({
        id,
        name,
        mimeType,
        size: tmp.size,
        s3Key: pendingKey(id),
        status: 'PENDING',
        ownerId: userId,
        folderId: folderId ?? null,
      });

      try {
        await this.storage.put(
          pendingKey(id),
          createReadStream(tmp.path),
          tmp.size,
          mimeType,
        );
        await this.files.update({ id }, { status: 'PROCESSING' });
        await this.storage.enqueue({ fileId: id, replacesFileId });
      } catch (e) {
        await this.files.delete({ id });
        await this.storage.delete(pendingKey(id)).catch(() => undefined);
        throw e;
      }
      return this.get(id);
    } finally {
      await unlink(tmp.path).catch(() => undefined);
    }
  }

  async details(userId: string, fileId: string) {
    const { access } = await this.access.requireFile(userId, fileId, 'READ');
    return { ...(await this.get(fileId)), access };
  }

  async download(userId: string, fileId: string) {
    const { file } = await this.access.requireFile(userId, fileId, 'READ');
    if (file.status !== 'READY')
      throw new ConflictException('El archivo todavía se está procesando');
    const obj = await this.storage.get(file.s3Key);
    return { file, body: obj.Body as Readable };
  }

  // Vista previa: el navegador no puede mandar el header Authorization en un
  // <video>, <audio> o <iframe>, así que se entrega una URL con un token
  // corto (15 min) que solo sirve para leer ESTE archivo.
  async previewUrl(userId: string, fileId: string) {
    const { file } = await this.access.requireFile(userId, fileId, 'READ');
    if (file.status !== 'READY')
      throw new ConflictException('El archivo todavía se está procesando');
    const token = await this.jwt.signAsync(
      { sub: userId, fileId, purpose: 'preview' },
      { expiresIn: '15m' },
    );
    return {
      url: `/files/${fileId}/stream?token=${encodeURIComponent(token)}`,
      mimeType: file.mimeType,
    };
  }

  async stream(fileId: string, token: string | undefined, rangeHeader?: string) {
    let payload: { sub: string; fileId: string; purpose: string };
    try {
      payload = await this.jwt.verifyAsync(token ?? '');
    } catch {
      throw new UnauthorizedException('Enlace de vista previa inválido o expirado');
    }
    if (payload.purpose !== 'preview' || payload.fileId !== fileId)
      throw new UnauthorizedException('Enlace de vista previa inválido');

    // Se revisa el permiso de nuevo: si dejaron de compartirlo, deja de verse.
    const { file } = await this.access.requireFile(payload.sub, fileId, 'READ');
    if (file.status !== 'READY')
      throw new ConflictException('El archivo todavía se está procesando');

    const range = parseRange(rangeHeader, file.size);
    if (range === 'invalid')
      throw new HttpException(
        'Rango no válido',
        HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
      );
    const obj = await this.storage.get(
      file.s3Key,
      range ? `bytes=${range.start}-${range.end}` : undefined,
    );
    return { file, body: obj.Body as Readable, range };
  }

  async rename(userId: string, fileId: string, name: string) {
    await this.access.requireFile(userId, fileId, 'EDIT');
    await this.files.update({ id: fileId }, { name });
    return this.get(fileId);
  }

  async remove(userId: string, fileId: string) {
    const { file } = await this.access.requireFile(userId, fileId, 'EDIT');
    await this.files.delete({ id: fileId });
    await this.storage.delete(file.s3Key).catch((e) =>
      this.logger.warn(`No se pudo borrar ${file.s3Key} de S3: ${e}`),
    );
  }

  // Cancela un archivo que aún no termina de procesarse.
  // (Si se cancela mientras el navegador todavía lo está enviando, basta con
  // abortar la petición: el backend nunca llega a registrarlo.)
  async cancel(userId: string, fileId: string) {
    await this.access.requireFile(userId, fileId, 'OWNER');
    const updated = await this.files.update(
      { id: fileId, status: In(['PENDING', 'PROCESSING']) },
      { status: 'CANCELLED' },
    );
    if (!updated.affected)
      throw new BadRequestException('El archivo ya terminó de procesarse');
    await this.storage.delete(pendingKey(fileId)).catch(() => undefined);
    return this.get(fileId);
  }

  private async get(fileId: string) {
    const file = await this.files.findOne({ select: fileSelect, where: { id: fileId } });
    return file && fileView(file);
  }

  private findByName(userId: string, folderId: string | undefined, name: string) {
    return this.files.findOne({
      select: { id: true },
      where: { ownerId: userId, folderId: folderId ?? IsNull(), name, status: Not('CANCELLED') },
      order: { createdAt: 'DESC' },
    });
  }

  // "informe.pdf" -> "informe (1).pdf", "informe (2).pdf"… el primer número libre.
  private async availableName(userId: string, folderId: string | undefined, name: string) {
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : '';
    const escape = (text: string) => text.replace(/[\\%_]/g, '\\$&');
    const rows = await this.files.find({
      select: { name: true },
      where: {
        ownerId: userId,
        folderId: folderId ?? IsNull(),
        name: Like(`${escape(stem)} (%)${escape(extension)}`),
        status: Not('CANCELLED'),
      },
    });
    const taken = new Set(rows.map((row) => row.name));
    for (let n = 1; ; n++) {
      const candidate = `${stem} (${n})${extension}`;
      if (!taken.has(candidate)) return candidate;
    }
  }
}

// Interpreta el header Range ("bytes=inicio-fin", "bytes=inicio-" o
// "bytes=-sufijo"). null = enviar el archivo completo.
function parseRange(header: string | undefined, size: number) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {
    start = Math.max(size - Number(m[2]), 0);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid' as const;
  return { start, end };
}

// Multer entrega el nombre en latin1; si en realidad venía en UTF-8
// (ñ, tildes) se recupera aquí.
function decodeName(name: string) {
  const utf8 = Buffer.from(name, 'latin1').toString('utf8');
  return utf8.includes('�') ? name : utf8;
}
