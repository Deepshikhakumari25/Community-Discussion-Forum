import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { CreateDirectMessageDto } from './dto/room.dto';
import { RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.rooms.list(user.sub);
  }

  @Post(':id/join')
  join(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.rooms.join(id, user.sub);
  }

  @Get(':id/messages')
  history(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query('before') before?: string,
  ) {
    if (before && Number.isNaN(Date.parse(before))) {
      throw new BadRequestException('before must be a valid ISO timestamp');
    }
    return this.rooms.history(id, user.sub, before);
  }

  @Post('direct')
  direct(
    @Body() input: CreateDirectMessageDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.rooms.createDirectMessage(input.username, user.sub);
  }
}
