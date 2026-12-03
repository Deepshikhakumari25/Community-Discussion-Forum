import { createHash } from 'node:crypto';
import { PrismaService } from '../src/prisma.service';
import { PasswordRecoveryService } from '../src/auth/password-recovery.service';

describe('PasswordRecoveryService', () => {
  it('consumes reset tokens once, updates the password, and revokes refresh sessions', async () => {
    const rawToken = 'a'.repeat(43);
    const record = {
      id: 'reset-1',
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
      userId: 'user-1',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      createdAt: new Date(),
      user: { id: 'user-1', isActive: true },
    };
    const tx = {
      passwordResetToken: {
        updateMany: jest.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 }),
      },
      user: { update: jest.fn().mockResolvedValue({}) },
      refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      passwordResetToken: { findUnique: jest.fn().mockResolvedValue(record) },
      $transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx)),
    } as unknown as PrismaService;
    const service = new PasswordRecoveryService(prisma);

    await expect(service.resetPassword(rawToken, 'A secure test password!')).resolves.toEqual({ success: true });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { passwordHash: expect.any(String) },
    });
    expect(tx.refreshToken.updateMany).toHaveBeenCalled();
    await expect(service.resetPassword(rawToken, 'A secure test password!')).rejects.toThrow('invalid or expired');
  });
});
