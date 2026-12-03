import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { CreateFlagDto, ResolveFlagDto } from './dto/flag.dto';
import { ModerationService } from './moderation.service';

@Controller()
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Post('posts/:id/flags')
  reportPost(
    @Param('id') id: string,
    @Body() input: CreateFlagDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.moderation.reportPost(id, user.sub, input.reason, input.details);
  }

  @Post('comments/:id/flags')
  reportComment(
    @Param('id') id: string,
    @Body() input: CreateFlagDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.moderation.reportComment(id, user.sub, input.reason, input.details);
  }

  @Get('moderation/flags')
  queue(@CurrentUser() user: AuthenticatedUser) {
    return this.moderation.queue(user.sub);
  }

  @Patch('moderation/flags/:id')
  resolve(
    @Param('id') id: string,
    @Body() input: ResolveFlagDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.moderation.resolve(
      id,
      user.sub,
      input.status,
    );
  }
}
