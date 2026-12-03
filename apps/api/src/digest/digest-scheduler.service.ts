import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { redisConnectionOptions } from './queue.config';

export const DIGEST_QUEUE = 'community-daily-digest';

@Injectable()
export class DigestSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DigestSchedulerService.name);
  private queue: Queue | null = null;

  async onModuleInit() {
    const timeZone = process.env.DAILY_DIGEST_TIMEZONE ?? 'UTC';
    new Intl.DateTimeFormat('en', { timeZone });

    this.queue = new Queue(DIGEST_QUEUE, {
      connection: redisConnectionOptions(),
    });
    await this.queue.upsertJobScheduler(
      'daily-digest-at-9am',
      { pattern: '0 9 * * *', tz: timeZone },
      {
        name: 'daily-digest',
        data: {},
        opts: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 30_000 },
          removeOnComplete: 100,
          removeOnFail: 1000,
        },
      },
    );
    this.logger.log(`Daily digest scheduled for 9:00 AM (${timeZone})`);
  }

  async onModuleDestroy() {
    await this.queue?.close();
  }
}
