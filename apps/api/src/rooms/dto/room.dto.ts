import { IsString, Matches, MaxLength } from 'class-validator';

export class CreateDirectMessageDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_]{3,24}$/)
  username!: string;
}
