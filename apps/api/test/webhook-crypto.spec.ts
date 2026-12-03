import { createWebhookSignature, isPrivateAddress, verifyWebhookSignature } from '../src/webhooks/webhooks.service';
import { decryptWebhookSecret, encryptWebhookSecret } from '../src/webhooks/webhook-crypto';

describe('webhook signatures', () => {
  it('accepts a matching signature within the allowed timestamp window', () => {
    const now = 1_800_000_000_000;
    const timestamp = String(Math.floor(now / 1000));
    const body = JSON.stringify({ event: 'POST_CREATED', id: 'post-1' });
    const signature = createWebhookSignature('test-secret', timestamp, body);

    expect(verifyWebhookSignature('test-secret', timestamp, body, signature, now)).toBe(true);
    expect(verifyWebhookSignature('wrong-secret', timestamp, body, signature, now)).toBe(false);
    expect(verifyWebhookSignature('test-secret', timestamp, `${body} `, signature, now)).toBe(false);
  });

  describe('webhook security helpers', () => {
    it('blocks private, reserved, and mapped IP ranges while allowing public addresses', () => {
      for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '192.0.2.10', '::1', '::ffff:8.8.8.8']) {
        expect(isPrivateAddress(address)).toBe(true);
      }
      expect(isPrivateAddress('8.8.8.8')).toBe(false);
      expect(isPrivateAddress('2606:4700:4700::1111')).toBe(false);
    });

    it('encrypts webhook secrets and rejects unauthenticated ciphertext', () => {
      const originalKey = process.env.WEBHOOK_ENCRYPTION_KEY;
      process.env.WEBHOOK_ENCRYPTION_KEY = 'test-only-webhook-encryption-key-32';
      try {
        const encrypted = encryptWebhookSecret('one-time-webhook-secret');
        expect(encrypted).not.toContain('one-time-webhook-secret');
        expect(decryptWebhookSecret(encrypted)).toBe('one-time-webhook-secret');
        expect(() => decryptWebhookSecret('unsupported-secret-format')).toThrow();
      } finally {
        if (originalKey === undefined) delete process.env.WEBHOOK_ENCRYPTION_KEY;
        else process.env.WEBHOOK_ENCRYPTION_KEY = originalKey;
      }
    });
  });

  it('rejects stale timestamps and malformed signatures', () => {
    const now = 1_800_000_000_000;
    const stale = String(Math.floor(now / 1000) - 301);

    expect(verifyWebhookSignature('test-secret', stale, '{}', 'sha256=invalid', now)).toBe(false);
    expect(verifyWebhookSignature('test-secret', 'not-a-time', '{}', 'sha256=invalid', now)).toBe(false);
  });
});
