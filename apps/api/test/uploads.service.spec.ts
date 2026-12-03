import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../src/prisma.service';
import { UploadsService } from '../src/uploads/uploads.service';

describe('UploadsService validation', () => {
  const originalConfiguration = {
    endpoint: process.env.MINIO_ENDPOINT,
    accessKey: process.env.MINIO_ACCESS_KEY,
    secretKey: process.env.MINIO_SECRET_KEY,
  };

  afterEach(() => {
    if (originalConfiguration.endpoint === undefined) delete process.env.MINIO_ENDPOINT;
    else process.env.MINIO_ENDPOINT = originalConfiguration.endpoint;
    if (originalConfiguration.accessKey === undefined) delete process.env.MINIO_ACCESS_KEY;
    else process.env.MINIO_ACCESS_KEY = originalConfiguration.accessKey;
    if (originalConfiguration.secretKey === undefined) delete process.env.MINIO_SECRET_KEY;
    else process.env.MINIO_SECRET_KEY = originalConfiguration.secretKey;
  });

  it('rejects oversize content before storage access', async () => {
    process.env.MINIO_ENDPOINT = 'http://127.0.0.1:9000';
    process.env.MINIO_ACCESS_KEY = 'test-access-key';
    process.env.MINIO_SECRET_KEY = 'test-secret-key';
    const service = new UploadsService({} as unknown as PrismaService);
    const file = {
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
      size: 5 * 1024 * 1024 + 1,
      mimetype: 'image/png',
      originalname: 'oversize.png',
    } as Express.Multer.File;

    await expect(service.upload(file, 'owner-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects content whose signature does not match an allowed MIME type', async () => {
    process.env.MINIO_ENDPOINT = 'http://127.0.0.1:9000';
    process.env.MINIO_ACCESS_KEY = 'test-access-key';
    process.env.MINIO_SECRET_KEY = 'test-secret-key';
    const service = new UploadsService({} as unknown as PrismaService);
    const body = Buffer.from('not actually an image');
    const file = {
      buffer: body,
      size: body.length,
      mimetype: 'image/png',
      originalname: 'fake.png',
    } as Express.Multer.File;

    await expect(service.upload(file, 'owner-1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
