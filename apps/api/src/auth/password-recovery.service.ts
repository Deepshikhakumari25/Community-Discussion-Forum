import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { hash } from 'bcrypt';
import { PrismaService } from '../prisma.service';

const TOKEN_TTL_MS = 30 * 60 * 1000;
const GENERIC_RESPONSE = {
  message: 'If an active account matches that email, password recovery instructions will be sent.',
};

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async requestReset(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: { id: true, email: true, isActive: true },
    });
    if (!user?.isActive) return GENERIC_RESPONSE;

    const smtpHost = process.env.SMTP_HOST;
    const from = process.env.EMAIL_FROM;
    if (!smtpHost || !from) {
      this.logger.warn('Password recovery requested but SMTP_HOST or EMAIL_FROM is not configured');
      return GENERIC_RESPONSE;
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = this.digest(rawToken);
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      }),
    ]);

    const transport = nodemailer.createTransport({
      host: smtpHost,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      ...(process.env.SMTP_USER && process.env.SMTP_PASSWORD
        ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
        : {}),
    });
    const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0].trim();
    const resetUrl = `${webOrigin.replace(/\/+$/, '')}/reset-password#token=${encodeURIComponent(rawToken)}`;
    try {
      await transport.sendMail({
        from,
        to: user.email,
        subject: 'Reset your Gather password',
        text: `Use this one-time link within 30 minutes to reset your Gather password:\n\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
      });
    } catch {
      await this.prisma.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null },
        data: { usedAt: new Date() },
      });
      this.logger.error('Password recovery email delivery failed; reset token was invalidated');
    } finally {
      transport.close();
    }
    return GENERIC_RESPONSE;
  }

  async resetPassword(rawToken: string, password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 UTF-8 bytes');
    }
    const tokenHash = this.digest(rawToken);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, isActive: true } } },
    });
    if (!record || record.usedAt || record.expiresAt <= new Date() || !record.user.isActive) {
      throw new UnauthorizedException('Reset link is invalid or expired');
    }
    const passwordHash = await hash(password, 12);
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          id: record.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('Reset link is invalid or expired');
      }
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      });
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    return { success: true };
  }

  private digest(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
