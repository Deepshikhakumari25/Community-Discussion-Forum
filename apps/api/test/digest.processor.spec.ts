import { PrismaClient } from '@forum/shared/prisma';
import { localDateKey, processDailyDigest } from '../src/digest/digest.processor';

describe('daily digest processor', () => {
  it('computes a date key in the configured timezone', () => {
    expect(localDateKey(new Date('2026-12-03T02:00:00.000Z'), 'Asia/Kolkata'))
      .toBe('2026-12-03');
    expect(localDateKey(new Date('2026-12-03T02:00:00.000Z'), 'America/Los_Angeles'))
      .toBe('2026-12-02');
  });

  it('records each active user and creates an in-app digest only when unread activity exists', async () => {
    const tx = {
      dailyDigest: { create: jest.fn().mockResolvedValue({}) },
      notification: {
        count: jest.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(0),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'user-a' }, { id: 'user-b' }]) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };

    await expect(processDailyDigest(
      prisma as unknown as PrismaClient,
      new Date('2026-12-03T12:00:00.000Z'),
      'UTC',
    )).resolves.toEqual({
      digestDate: '2026-12-03',
      usersProcessed: 2,
      notificationsCreated: 1,
    });
    expect(tx.dailyDigest.create).toHaveBeenCalledTimes(2);
    expect(tx.notification.create).toHaveBeenCalledTimes(1);
    expect(tx.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        recipientId: 'user-a',
        type: 'SYSTEM',
        title: 'Your daily community digest',
      }),
    });
  });
});
