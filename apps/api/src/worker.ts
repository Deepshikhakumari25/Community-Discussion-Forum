import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import { PrismaClient } from '@forum/shared/prisma';
import { DIGEST_QUEUE } from './digest/digest-scheduler.service';
import { processDailyDigest } from './digest/digest.processor';
import { redisConnectionOptions } from './digest/queue.config';
import { WEBHOOK_QUEUE } from './webhooks/webhook-queue.service';
import { processWebhookDelivery } from './webhooks/webhooks.service';

const envPaths = [
  resolve(__dirname, '../../../.env'),
  resolve(__dirname, '../../../../.env'),
];
dotenv.config({ path: envPaths.find((path) => existsSync(path)) ?? envPaths[0] });

const logger = new Logger('BackgroundWorker');
const prisma = new PrismaClient();
const worker = new Worker(
  DIGEST_QUEUE,
  async (job) => {
    if (job.name !== 'daily-digest') throw new Error(`Unsupported job: ${job.name}`);
    const result = await processDailyDigest(prisma);
    logger.log(`Daily digest ${result.digestDate}: processed ${result.usersProcessed} users`);
    return result;
  },
  { connection: redisConnectionOptions(), concurrency: 2 },
);
const webhookWorker = new Worker(
  WEBHOOK_QUEUE,
  async (job) => {
    if (job.name !== 'deliver-webhook') throw new Error(`Unsupported job: ${job.name}`);
    await processWebhookDelivery(prisma, job.data.deliveryId);
  },
  { connection: redisConnectionOptions(), concurrency: 4 },
);

worker.on('failed', (job, error) => {
  logger.error(`Job ${job?.id ?? 'unknown'} failed`, error.stack);
});
worker.on('error', (error) => logger.error('Worker error', error.stack));
worker.on('ready', () => logger.log('Background worker is ready'));
webhookWorker.on('failed', (job, error) => {
  logger.error(`Webhook job ${job?.id ?? 'unknown'} failed`, error.stack);
  if (job && job.attemptsMade >= Number(job.opts.attempts ?? 1)) {
    void prisma.webhookDelivery.updateMany({
      where: { id: String(job.data.deliveryId), status: { not: 'DELIVERED' } },
      data: {
        status: 'FAILED',
        lastError: error.message.slice(0, 1000),
        attempts: job.attemptsMade,
      },
    }).catch((failure: unknown) => {
      logger.error(
        'Unable to persist terminal webhook delivery failure',
        failure instanceof Error ? failure.stack : undefined,
      );
    });
  }
});
webhookWorker.on('error', (error) => logger.error('Webhook worker error', error.stack));
webhookWorker.on('ready', () => logger.log('Webhook delivery worker is ready'));

async function shutdown() {
  await Promise.all([worker.close(), webhookWorker.close()]);
  await prisma.$disconnect();
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
