import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { PasswordRecoveryService } from '../src/auth/password-recovery.service';
import { UploadsController } from '../src/uploads/uploads.controller';
import { UploadsService } from '../src/uploads/uploads.service';
import { WebhooksController } from '../src/webhooks/webhooks.controller';
import { WebhooksService } from '../src/webhooks/webhooks.service';

const request = require('supertest') as typeof import('supertest');

describe('feature HTTP integration', () => {
  it('validates auth request DTOs and serves password-recovery requests generically', async () => {
    const recovery = {
      requestReset: jest.fn().mockResolvedValue({
        message: 'If an active account matches that email, password recovery instructions will be sent.',
      }),
      resetPassword: jest.fn().mockResolvedValue({ success: true }),
    };
    const auth = { register: jest.fn(), login: jest.fn(), refresh: jest.fn(), logout: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: PasswordRecoveryService, useValue: recovery },
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    try {
      await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'not-an-email' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/auth/forgot-password')
        .send({ email: 'member@example.test' })
        .expect(201)
        .expect(({ body }) => expect(body.message).toMatch(/If an active account matches/));
      expect(recovery.requestReset).toHaveBeenCalledWith('member@example.test');
      await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'short', password: 'long-enough-password' })
        .expect(400);
      expect(recovery.resetPassword).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('rejects uploads without a supported file before calling storage', async () => {
    const uploads = { upload: jest.fn().mockResolvedValue({ id: 'upload-1' }) };
    const moduleRef = await Test.createTestingModule({
      controllers: [UploadsController],
      providers: [{ provide: UploadsService, useValue: uploads }],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.use((req: { user?: { sub: string; role: string } }, _res: unknown, next: () => void) => {
      req.user = { sub: 'member-1', role: 'MEMBER' };
      next();
    });
    await app.init();

    try {
      await request(app.getHttpServer()).post('/uploads').expect(400);
      await request(app.getHttpServer())
        .post('/uploads')
        .attach('file', Buffer.from('not an image'), { filename: 'payload.txt', contentType: 'text/plain' })
        .expect(400);
      expect(uploads.upload).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('validates webhook URLs and events at the HTTP boundary', async () => {
    const webhooks = { register: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      controllers: [WebhooksController],
      providers: [{ provide: WebhooksService, useValue: webhooks }],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.use((req: { user?: { sub: string; role: string } }, _res: unknown, next: () => void) => {
      req.user = { sub: 'member-1', role: 'MEMBER' };
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    try {
      await request(app.getHttpServer())
        .post('/webhooks')
        .send({ url: 'http://example.com/hook', events: ['POST_CREATED'] })
        .expect(400);
      await request(app.getHttpServer())
        .post('/webhooks')
        .send({ url: 'https://example.com/hook', events: ['UNKNOWN_EVENT'] })
        .expect(400);
      expect(webhooks.register).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});
