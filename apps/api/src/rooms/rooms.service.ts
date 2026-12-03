import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoomType } from '@forum/shared/prisma';
import { PrismaService } from '../prisma.service';

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const memberships = await this.prisma.roomMember.findMany({
      where: { userId },
      select: { roomId: true },
    });
    const memberRoomIds = memberships.map(({ roomId }) => roomId);
    return this.prisma.room.findMany({
      where: {
        OR: [
          { type: RoomType.CHANNEL, isPrivate: false },
          { id: { in: memberRoomIds } },
        ],
      },
      include: {
        _count: { select: { members: true } },
        members: {
          where: { userId },
          select: { joinedAt: true },
          take: 1,
        },
      },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });
  }

  async join(roomId: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');
    const membership = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
    });
    if (membership) return { joined: true };
    if (room.type !== RoomType.CHANNEL || room.isPrivate) {
      throw new ForbiddenException('You are not a member of this private room');
    }
    await this.prisma.roomMember.upsert({
      where: { roomId_userId: { roomId, userId } },
      create: { roomId, userId },
      update: {},
    });
    return { joined: true };
  }

  async history(roomId: string, userId: string, before?: string) {
    await this.requireAccess(roomId, userId);
    return this.prisma.message.findMany({
      where: {
        roomId,
        ...(before ? { createdAt: { lt: new Date(before) } } : {}),
      },
      include: {
        sender: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }).then((messages) => messages.reverse());
  }

  async createDirectMessage(username: string, userId: string) {
    const recipient = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (!recipient || recipient.id === userId) {
      throw new NotFoundException('A different community member was not found');
    }
    const dmKey = [userId, recipient.id].sort().join(':');
    return this.prisma.room.upsert({
      where: { dmKey },
      update: {},
      create: {
        name: 'Direct message',
        type: RoomType.DM,
        isPrivate: true,
        dmKey,
        members: { create: [{ userId }, { userId: recipient.id }] },
      },
      include: {
        _count: { select: { members: true } },
        members: { where: { userId }, select: { joinedAt: true } },
      },
    });
  }

  async requireAccess(roomId: string, userId: string) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException('Room not found');
    const member = await this.prisma.roomMember.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { roomId: true },
    });
    if (member) return room;
    if (room.type === RoomType.CHANNEL && !room.isPrivate) {
      await this.prisma.roomMember.upsert({
        where: { roomId_userId: { roomId, userId } },
        create: { roomId, userId },
        update: {},
      });
      return room;
    }
    throw new ForbiddenException('You are not a member of this private room');
  }
}
