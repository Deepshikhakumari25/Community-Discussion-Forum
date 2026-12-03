import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { redisConnectionOptions } from '../digest/queue.config';

export const WEBHOOK_QUEUE = 'community-webhook-delivery';

@Injectable()
export class WebhookQueueService implements OnModuleDestroy {
  private readonly queue = new Queue(WEBHOOK_QUEUE, {
    connection: redisConnectionOptions(),
  });

  enqueue(deliveryId: string) {
    return this.queue.add(
      'deliver-webhook',
      { deliveryId },
      {
        jobId: deliveryId,
        attempts: 5,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 100,
        removeOnFail: 1000,
      },
    );
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
