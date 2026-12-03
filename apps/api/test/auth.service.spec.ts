import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcrypt';

describe('AuthService', () => {
  const prisma = {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const jwt = { signAsync: jest.fn(), verifyAsync: jest.fn() };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    jwt as unknown as JwtService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.create.mockImplementation(({ data }) => Promise.resolve({
      id: 'user-id',
      email: data.email,
      username: data.username,
      displayName: data.displayName,
      passwordHash: data.passwordHash,
      bio: '',
      avatarUrl: null,
      role: 'MEMBER',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    prisma.refreshToken.create.mockResolvedValue({});
    jwt.signAsync.mockResolvedValueOnce('refresh-token').mockResolvedValueOnce('access-token');
  });

  it('creates an account with a bcrypt password hash and stores a refresh-token digest', async () => {
    const result = await service.register({
      email: 'Member@example.test',
      username: 'member_one',
      displayName: 'Member',
      password: 'a secure password',
    });

    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toBe('refresh-token');
    const createdUser = prisma.user.create.mock.calls[0][0].data;
    await expect(compare('a secure password', createdUser.passwordHash)).resolves.toBe(true);
    expect(createdUser.email).toBe('member@example.test');
    expect(prisma.refreshToken.create.mock.calls[0][0].data.tokenHash).not.toBe('refresh-token');
  });

  it('rejects duplicate email or username before creating an account', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'existing-id' });
    await expect(service.register({
      email: 'member@example.test',
      username: 'member_one',
      displayName: 'Member',
      password: 'a secure password',
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('does not disclose whether an email exists for invalid login credentials', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.login({
      email: 'missing@example.test',
      password: 'not-the-password',
    })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
