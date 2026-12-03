import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

export const WEBHOOK_EVENTS = [
  'POST_CREATED',
  'POST_UPDATED',
  'POST_DELETED',
  'COMMENT_CREATED',
] as const;

export class CreateWebhookDto {
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  url!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(WEBHOOK_EVENTS.length)
  @IsIn(WEBHOOK_EVENTS, { each: true })
  events!: (typeof WEBHOOK_EVENTS)[number][];
}
