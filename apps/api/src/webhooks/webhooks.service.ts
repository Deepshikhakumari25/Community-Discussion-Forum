import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request as httpsRequest } from 'node:https';
import { Prisma, PrismaClient } from '@forum/shared/prisma';
import { PrismaService } from '../prisma.service';
import { CreateWebhookDto, WEBHOOK_EVENTS } from './webhook.dto';
import { encryptWebhookSecret } from './webhook-crypto';
import { WebhookQueueService } from './webhook-queue.service';

type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export function isPrivateAddress(address: string) {
  const ip = address.toLowerCase().split('%')[0];
  if (isIP(ip) === 4) {
    const [a, b, c] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113);
  }
  if (isIP(ip) === 6) {
    const firstHextet = Number.parseInt(ip.split(':')[0], 16);
    const globalUnicast = firstHextet >= 0x2000 && firstHextet <= 0x3fff;
    return !globalUnicast || ip.startsWith('2001:0:') ||
      ip.startsWith('2001:db8:') || ip.startsWith('2001:10:') ||
      ip.startsWith('2001:20:') || ip.startsWith('2002:');
  }
  return true;
}

async function resolveWebhookTarget(rawUrl: string) {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new BadRequestException('Webhook URL must be a valid public HTTPS endpoint');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.test')
  ) {
    throw new BadRequestException('Webhook URL must use a public HTTPS host');
  }

  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) as 4 | 6 }]
    : await lookup(hostname, { all: true, verbatim: true }).catch(() => []);
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new BadRequestException('Webhook URL must resolve only to public IP addresses');
  }
  return { url, address: addresses[0].address, family: addresses[0].family };
}

async function validateWebhookUrl(rawUrl: string) {
  return (await resolveWebhookTarget(rawUrl)).url.toString();
}

async function sendWebhookRequest(
  url: URL,
  address: string,
  family: number,
  headers: Record<string, string>,
  body: string,
) {
  return new Promise<number>((resolve, reject) => {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const request = httpsRequest(
      {
        protocol: 'https:',
        hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers,
        agent: false,
        servername: isIP(hostname) ? undefined : hostname,
        lookup: (_hostname, _options, callback) => callback(null, address, family),
      },
      (response) => {
        response.resume();
        response.once('end', () => resolve(response.statusCode ?? 0));
      },
    );
    request.setTimeout(10_000, () => request.destroy(new Error('Webhook request timed out')));
    request.once('error', reject);
    request.end(body);
  });
}

export function createWebhookSignature(secret: string, timestamp: string, body: string) {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

export function verifyWebhookSignature(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  now = Date.now(),
) {
  const seconds = Number(timestamp);
  if (!Number.isInteger(seconds) || Math.abs(Math.floor(now / 1000) - seconds) > 300) return false;
  const expected = Buffer.from(createWebhookSignature(secret, timestamp, body));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function processWebhookDelivery(prisma: PrismaClient, deliveryId: string) {
  const delivery = await prisma.webhookDelivery.findUnique({
    where: { id: deliveryId },
    include: { webhook: true },
  });
  if (!delivery || !delivery.webhook.isActive) {
    if (delivery) {
      await prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'FAILED', lastError: 'Subscription is inactive' },
      });
    }
    return;
  }

  const { url, address, family } = await resolveWebhookTarget(delivery.webhook.url);
  const body = JSON.stringify(delivery.payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const secret = (await import('./webhook-crypto')).decryptWebhookSecret(delivery.webhook.secret);
  const signature = createWebhookSignature(secret, timestamp, body);
  const attempts = delivery.attempts + 1;
  let status: number;
  try {
    status = await sendWebhookRequest(
      url,
      address,
      family,
      {
        'content-type': 'application/json',
        'user-agent': 'Gather-Webhooks/1.0',
        'x-gather-event': delivery.event,
        'x-gather-delivery': delivery.id,
        'x-gather-timestamp': timestamp,
        'x-gather-signature': signature,
      },
      body,
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Network request failed';
    await prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { attempts, lastError: detail.slice(0, 1000) },
    });
    throw error;
  }

  await prisma.webhookDelivery.update({
    where: { id: deliveryId },
    data: {
      attempts,
      lastStatus: status,
      ...(status >= 200 && status < 300
        ? { status: 'DELIVERED', deliveredAt: new Date(), lastError: null }
        : { lastError: `Endpoint returned HTTP ${status}` }),
    },
  });
  if (status < 200 || status >= 300) throw new Error(`Webhook endpoint returned HTTP ${status}`);
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: WebhookQueueService,
  ) {}

  async register(input: CreateWebhookDto, ownerId: string) {
    const url = await validateWebhookUrl(input.url);
    const secret = randomBytes(32).toString('base64url');
    const webhook = await this.prisma.webhook.create({
      data: {
        url,
        secret: encryptWebhookSecret(secret),
        events: [...new Set(input.events)],
        ownerId,
      },
      select: { id: true, url: true, events: true, createdAt: true },
    });
    return { ...webhook, secret };
  }

  list(ownerId: string) {
    return this.prisma.webhook.findMany({
      where: { ownerId },
      select: { id: true, url: true, events: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deactivate(id: string, ownerId: string) {
    const result = await this.prisma.webhook.updateMany({
      where: { id, ownerId },
      data: { isActive: false },
    });
    if (!result.count) throw new NotFoundException('Webhook not found');
    return { success: true };
  }

  async deliveries(id: string, ownerId: string) {
    const webhook = await this.prisma.webhook.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!webhook) throw new NotFoundException('Webhook not found');
    if (webhook.ownerId !== ownerId) throw new ForbiddenException('Webhook not found');
    return this.prisma.webhookDelivery.findMany({
      where: { webhookId: id },
      select: {
        id: true,
        event: true,
        status: true,
        attempts: true,
        lastStatus: true,
        lastError: true,
        deliveredAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async dispatch(event: WebhookEvent, payload: Record<string, unknown>) {
    const subscriptions = await this.prisma.webhook.findMany({
      where: { isActive: true, events: { has: event } },
      select: { id: true },
    });
    for (const webhook of subscriptions) {
      const delivery = await this.prisma.webhookDelivery.create({
        data: {
          webhookId: webhook.id,
          event,
          payload: payload as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      try {
        await this.queue.enqueue(delivery.id);
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Queue rejected delivery';
        await this.prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: { status: 'FAILED', lastError: detail.slice(0, 1000) },
        });
        this.logger.error(`Webhook delivery ${delivery.id} could not be queued: ${detail}`);
      }
    }
  }

  async deliver(deliveryId: string) {
    return processWebhookDelivery(this.prisma, deliveryId);
  }
}
