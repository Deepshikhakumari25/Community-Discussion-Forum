import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, Prisma, UserRole } from '@forum/shared/prisma';
import { PrismaService } from '../prisma.service';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers(pageValue?: string) {
    const page = Math.max(1, Math.min(10_000, Number(pageValue) || 1));
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        select: {
          id: true,
          username: true,
          displayName: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * 30,
        take: 30,
      }),
      this.prisma.user.count(),
    ]);
    return { items, page, pageSize: 30, total };
  }

  async setRole(userId: string, role: UserRole, actorId: string) {
    if (userId === actorId) {
      throw new ConflictException('You cannot change your own role');
    }

    return this.prisma.$transaction(
      async (tx) => {
        const target = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, role: true, isActive: true },
        });
        if (!target) throw new NotFoundException('User not found');

        if (target.role === UserRole.ADMIN && role !== UserRole.ADMIN && target.isActive) {
          const activeAdmins = await tx.user.count({
            where: { role: UserRole.ADMIN, isActive: true },
          });
          if (activeAdmins <= 1) {
            throw new ConflictException('The last active administrator cannot be demoted');
          }
        }

        return tx.user.update({
          where: { id: userId },
          data: { role },
          select: {
            id: true,
            username: true,
            displayName: true,
            role: true,
            isActive: true,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async announce(
    input: { title: string; body: string; link?: string },
    actorId: string,
  ) {
    const recipients = await this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    if (recipients.length === 0) return { recipientCount: 0 };

    const result = await this.prisma.notification.createMany({
      data: recipients.map(({ id }) => ({
        recipientId: id,
        actorId,
        type: NotificationType.SYSTEM,
        title: input.title.trim(),
        body: input.body.trim(),
        link: input.link,
      })),
    });
    return { recipientCount: result.count };
  }
}
