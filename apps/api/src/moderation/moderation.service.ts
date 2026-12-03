import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FlagStatus, Prisma, UserRole } from '@forum/shared/prisma';
import { PrismaService } from '../prisma.service';

type ResolvableFlagStatus = Exclude<FlagStatus, 'PENDING'>;

@Injectable()
export class ModerationService {
  constructor(private readonly prisma: PrismaService) {}

  async reportPost(postId: string, reporterId: string, reason: string, details = '') {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, deletedAt: null },
      select: { id: true },
    });
    if (!post) throw new NotFoundException('Post not found');
    return this.createReport(
      { reporterId, postId },
      { reporterId, postId, reason, details },
    );
  }

  async reportComment(commentId: string, reporterId: string, reason: string, details = '') {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, deletedAt: null },
      select: { id: true },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    return this.createReport(
      { reporterId, commentId },
      { reporterId, commentId, reason, details },
    );
  }

  async queue(userId: string) {
    await this.requireModerator(userId);
    return this.prisma.flag.findMany({
      include: {
        reporter: { select: { id: true, username: true, displayName: true } },
        moderator: { select: { id: true, username: true, displayName: true } },
        post: { select: { id: true, title: true } },
        comment: { select: { id: true, body: true, postId: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      take: 100,
    });
  }

  async resolve(flagId: string, moderatorId: string, status: ResolvableFlagStatus) {
    await this.requireModerator(moderatorId);
    const result = await this.prisma.flag.updateMany({
      where: { id: flagId, status: FlagStatus.PENDING },
      data: { status, moderatorId, resolvedAt: new Date() },
    });
    if (result.count === 0) {
      const exists = await this.prisma.flag.findUnique({ where: { id: flagId }, select: { id: true } });
      if (!exists) throw new NotFoundException('Report not found');
      throw new ConflictException('This report has already been resolved');
    }
    return this.prisma.flag.findUnique({ where: { id: flagId } });
  }

  private async createReport(
    where: { reporterId: string; postId?: string; commentId?: string },
    data: Prisma.FlagUncheckedCreateInput,
  ) {
    const existing = await this.prisma.flag.findFirst({
      where: {
        reporterId: where.reporterId,
        ...(where.postId ? { postId: where.postId } : {}),
        ...(where.commentId ? { commentId: where.commentId } : {}),
      },
      select: { id: true },
    });
    if (existing) throw new ConflictException('You have already reported this content');
    try {
      return await this.prisma.flag.create({ data });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You have already reported this content');
      }
      throw error;
    }
  }

  private async requireModerator(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    if (!user || !user.isActive || (user.role !== UserRole.ADMIN && user.role !== UserRole.MOD)) {
      throw new ForbiddenException('Moderator permissions are required');
    }
  }
}
