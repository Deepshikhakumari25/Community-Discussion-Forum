import { PrismaClient } from '@forum/shared/prisma';
import { encryptWebhookSecret } from '../src/webhooks/webhook-crypto';

async function main() {
  const prisma = new PrismaClient();
  try {
    const subscriptions = await prisma.webhook.findMany({
      select: { id: true, secret: true },
    });
    let encrypted = 0;
    for (const webhook of subscriptions) {
      if (webhook.secret.startsWith('v1:')) continue;
      const result = await prisma.webhook.updateMany({
        where: { id: webhook.id, secret: webhook.secret },
        data: { secret: encryptWebhookSecret(webhook.secret) },
      });
      encrypted += result.count;
    }
    console.log(`Encrypted ${encrypted} legacy webhook secret(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error('Webhook secret encryption failed.');
  console.error(error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
