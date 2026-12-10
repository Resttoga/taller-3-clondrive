import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export const UPLOAD_CONFLICTS = ['replace', 'keep-both'] as const;
export type UploadConflict = (typeof UPLOAD_CONFLICTS)[number];

export class UploadDto {
  @IsOptional()
  @IsUUID()
  folderId?: string;

  @IsOptional()
  @IsIn(UPLOAD_CONFLICTS)
  conflict?: UploadConflict;
}

export class CheckConflictsDto {
  @IsOptional()
  @IsUUID()
  folderId?: string;

  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  names: string[];
}
