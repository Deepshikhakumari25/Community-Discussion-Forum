import { Body, Controller, Get, NotFoundException, Param, Patch } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthenticatedUser } from '../auth/auth.types';
import { Public } from '../auth/public.decorator';
import { PrismaService } from '../prisma.service';
import { UpdateProfileDto } from './dto/profile.dto';

@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: user.sub },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        bio: true,
        avatarUrl: true,
        role: true,
        createdAt: true,
        _count: { select: { posts: true, comments: true } },
      },
    });
  }

  @Patch('me')
  update(
    @Body() input: UpdateProfileDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.user.update({
      where: { id: user.sub },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName.trim() } : {}),
        ...(input.bio !== undefined ? { bio: input.bio.trim() } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        bio: true,
        avatarUrl: true,
        role: true,
        updatedAt: true,
      },
    });
  }

  @Public()
  @Get(':username')
  async profile(@Param('username') username: string) {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        displayName: true,
        bio: true,
        avatarUrl: true,
        role: true,
        createdAt: true,
        posts: {
          where: { deletedAt: null },
          select: { id: true, title: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        _count: { select: { posts: true, comments: true } },
      },
    });
    if (!user || !user.posts) throw new NotFoundException('Member not found');
    return user;
  }
}
