import { FlagStatus } from '@forum/shared/prisma';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateFlagDto {
  @IsString()
  @Matches(/^(SPAM|HARASSMENT|HATE|MISINFORMATION|OTHER)$/)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  details?: string;
}

export class ResolveFlagDto {
  @IsIn([FlagStatus.APPROVED, FlagStatus.REJECTED])
  status!: Exclude<FlagStatus, 'PENDING'>;
}
