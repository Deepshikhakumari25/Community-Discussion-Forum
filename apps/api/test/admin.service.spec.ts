import { ConflictException, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma, UserRole } from '@forum/shared/prisma';
import { AdminService } from '../src/admin/admin.service';
import { PrismaService } from '../src/prisma.service';

describe('AdminService', () => {
  const tx = {
    user: {
      findUnique: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    user: { findMany: jest.fn(), findUnique: jest.fn(), count: jest.fn() },
    notification: { createMany: jest.fn() },
  };
  const service = new AdminService(prisma as unknown as PrismaService);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prevents an administrator from changing their own role', async () => {
    await expect(service.setRole('admin-id', UserRole.MEMBER, 'admin-id'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not demote the last active administrator', async () => {
    tx.user.findUnique.mockResolvedValue({
      id: 'target-id',
      role: UserRole.ADMIN,
      isActive: true,
    });
    tx.user.count.mockResolvedValue(1);

    await expect(service.setRole('target-id', UserRole.MOD, 'another-admin'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('creates system notifications for active members', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'member-a' }, { id: 'member-b' }]);
    prisma.notification.createMany.mockResolvedValue({ count: 2 });

    await expect(service.announce(
      { title: 'Community update', body: 'A new announcement' },
      'admin-id',
    )).resolves.toEqual({ recipientCount: 2 });
    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [
        {
          recipientId: 'member-a',
          actorId: 'admin-id',
          type: NotificationType.SYSTEM,
          title: 'Community update',
          body: 'A new announcement',
          link: undefined,
        },
        {
          recipientId: 'member-b',
          actorId: 'admin-id',
          type: NotificationType.SYSTEM,
          title: 'Community update',
          body: 'A new announcement',
          link: undefined,
        },
      ],
    });
  });
});
