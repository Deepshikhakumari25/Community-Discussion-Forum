import {
  ConflictException,
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User } from '@forum/shared/prisma';
import { compare, hash } from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const TOKEN_COST = 12;

function ttlSeconds(value: string) {
  const match = /^(\d+)(s|m|h|d)$/.exec(value);
  if (!match) throw new Error('JWT TTL must use seconds, minutes, hours, or days (for example 15m)');
  const amount = Number(match[1]);
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] as 's' | 'm' | 'h' | 'd'];
  return amount * multiplier;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(input: RegisterDto) {
    this.validatePasswordLength(input.password);
    const email = input.email.toLowerCase();
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username: input.username }] },
      select: { id: true },
    });
    if (existing) throw new ConflictException('Email or username is already in use');

    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          username: input.username,
          displayName: input.displayName,
          passwordHash: await hash(input.password, TOKEN_COST),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email or username is already in use');
      }
      throw error;
    }
    return this.issueTokens(user);
  }

  async login(input: LoginDto) {
    this.validatePasswordLength(input.password);
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
    });
    if (!user || !user.isActive || !(await compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueTokens(user);
  }

  async refresh(rawToken: string) {
    const payload = await this.jwt
      .verifyAsync<{ sub: string; jti: string }>(rawToken, {
        secret: process.env.JWT_REFRESH_SECRET,
      })
      .catch(() => {
        throw new UnauthorizedException('Invalid or expired refresh token');
      });
    const tokenHash = this.digest(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (
      !stored ||
      stored.id !== payload.jti ||
      stored.userId !== payload.sub ||
      stored.revokedAt ||
      stored.expiresAt <= new Date() ||
      !stored.user.isActive
    ) {
      throw new UnauthorizedException('Refresh token is no longer valid');
    }

    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) throw new UnauthorizedException('Refresh token was already used');
    return this.issueTokens(stored.user);
  }

  async logout(rawToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.digest(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  private async issueTokens(user: User) {
    const safeUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
    };
    const accessSecret = this.requiredSecret('JWT_ACCESS_SECRET');
    const refreshSecret = this.requiredSecret('JWT_REFRESH_SECRET');
    const tokenId = randomUUID();
    const refreshTtl = ttlSeconds(process.env.JWT_REFRESH_TTL ?? '7d');
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, username: user.username, role: user.role, jti: tokenId },
      { secret: refreshSecret, expiresIn: refreshTtl },
    );

    await this.prisma.refreshToken.create({
      data: {
        id: tokenId,
        tokenHash: this.digest(refreshToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + refreshTtl * 1000),
      },
    });
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, username: user.username, role: user.role },
      {
        secret: accessSecret,
        expiresIn: ttlSeconds(process.env.JWT_ACCESS_TTL ?? '15m'),
      },
    );
    return { user: safeUser, accessToken, refreshToken };
  }

  private digest(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private requiredSecret(name: string) {
    const secret = process.env[name];
    if (!secret || secret.length < 32) throw new Error(`${name} must be set to at least 32 characters`);
    return secret;
  }

  private validatePasswordLength(password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 UTF-8 bytes');
    }
  }
}
