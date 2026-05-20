import { afterEach, describe, it, expect, vi } from 'vitest';
import type { IEmailProvider, ProviderSendResponse, SendGridMailSendRequest } from '@notification-service/shared';
import { ProviderManager } from '../services/provider-manager.js';

function createMockProvider(
  name: 'sendgrid' | 'ses' | 'postmark',
  handler: () => Promise<ProviderSendResponse>,
): IEmailProvider {
  return { name, send: vi.fn(handler) };
}

const payload: SendGridMailSendRequest = {
  personalizations: [{ to: [{ email: 'test@example.com' }] }],
  from: { email: 'sender@test.com' },
  subject: 'Test',
  content: [{ type: 'text/plain', value: 'Hello' }],
};

describe('ProviderManager', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('basic send', () => {
    it('should use the first provider when healthy', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 202,
        messageId: 'sg-123',
        provider: 'sendgrid',
      }));
      const pm = new ProviderManager([sg]);

      const result = await pm.send(payload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('sendgrid');
      expect(result.messageId).toBe('sg-123');
      expect(result.attempts).toHaveLength(1);
    });
  });

  describe('failover', () => {
    it('should try next provider when first returns 5xx', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 500,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-456',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('ses');
      expect(result.attempts).toHaveLength(2);
      expect(result.attempts[0].provider).toBe('sendgrid');
      expect(result.attempts[0].statusCode).toBe(500);
      expect(result.attempts[1].provider).toBe('ses');
    });

    it('should try next provider when first returns 403', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 403,
        provider: 'sendgrid',
      }));
      const postmark = createMockProvider('postmark', async () => ({
        statusCode: 200,
        messageId: 'pm-789',
        provider: 'postmark',
      }));
      const pm = new ProviderManager([sg, postmark]);

      const result = await pm.send(payload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('postmark');
    });

    it('should try next provider when first returns 429', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 429,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-x',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('ses');
    });

    it('should try next provider on network error', async () => {
      const sg = createMockProvider('sendgrid', async () => {
        throw new Error('ECONNREFUSED');
      });
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-ok',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('ses');
      expect(result.attempts[0].error).toBe('ECONNREFUSED');
    });

    it('should fail when all providers fail', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 500,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => {
        throw new Error('timeout');
      });
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(false);
      expect(result.error).toBe('All providers failed');
      expect(result.attempts).toHaveLength(2);
    });

    it('should not treat unclassified non-2xx responses as success', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 401,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-ok',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('ses');
      expect(result.attempts).toHaveLength(2);
      expect(result.attempts[0].error).toBe('Provider returned 401');
    });
  });

  describe('bad payload (no retry)', () => {
    it('should NOT retry on 400 (bad payload)', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 400,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-ok',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(false);
      expect(result.attempts).toHaveLength(1);
      expect(ses.send).not.toHaveBeenCalled();
    });

    it('should NOT retry on 422', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 422,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(payload);

      expect(result.success).toBe(false);
      expect(result.attempts).toHaveLength(1);
    });
  });

  describe('cooldown', () => {
    it('should put provider in cooldown after consecutive failures', async () => {
      let sgCalls = 0;
      const sg = createMockProvider('sendgrid', async () => {
        sgCalls++;
        return { statusCode: 500, provider: 'sendgrid' };
      });
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-ok',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses], {
        maxFailures: 3,
        cooldownMs: 60_000,
      });

      // First 3 sends: SendGrid fails, SES succeeds
      for (let i = 0; i < 3; i++) {
        const result = await pm.send(payload);
        expect(result.success).toBe(true);
        expect(result.provider).toBe('ses');
      }
      expect(sgCalls).toBe(3);

      // 4th send: SendGrid should be in cooldown, skipped entirely
      sgCalls = 0;
      const result = await pm.send(payload);
      expect(result.success).toBe(true);
      expect(result.provider).toBe('ses');
      expect(sgCalls).toBe(0); // SendGrid was skipped
    });

    it('should reset consecutive failures on success', async () => {
      let sgFailNext = true;
      const sg = createMockProvider('sendgrid', async () => {
        if (sgFailNext) return { statusCode: 500, provider: 'sendgrid' };
        return { statusCode: 202, messageId: 'sg-ok', provider: 'sendgrid' };
      });
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-ok',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses], { maxFailures: 3 });

      // 2 failures
      await pm.send(payload);
      await pm.send(payload);

      // Then success
      sgFailNext = false;
      const result = await pm.send(payload);
      expect(result.success).toBe(true);
      expect(result.provider).toBe('sendgrid');

      // Check health: should be reset
      const health = pm.getHealthStatus();
      expect(health[0].consecutiveFailures).toBe(0);
    });

    it('should retry a provider after cooldown expires', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      let sgShouldFail = true;
      const sg = createMockProvider('sendgrid', async () => {
        if (sgShouldFail) return { statusCode: 500, provider: 'sendgrid' };
        return { statusCode: 202, messageId: 'sg-recovered', provider: 'sendgrid' };
      });
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        messageId: 'ses-ok',
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses], {
        maxFailures: 1,
        cooldownMs: 1_000,
      });

      await pm.send(payload);
      expect(sg.send).toHaveBeenCalledTimes(1);

      await pm.send(payload);
      expect(sg.send).toHaveBeenCalledTimes(1);

      sgShouldFail = false;
      vi.setSystemTime(new Date('2026-01-01T00:00:01.001Z'));

      const recovered = await pm.send(payload);
      expect(recovered.success).toBe(true);
      expect(recovered.provider).toBe('sendgrid');
      expect(recovered.messageId).toBe('sg-recovered');
      expect(sg.send).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });
  });

  describe('template-only sends', () => {
    const templatePayload: SendGridMailSendRequest = {
      personalizations: [{ to: [{ email: 'test@example.com' }] }],
      from: { email: 'sender@test.com' },
      template_id: 'd-abc123',
      // No content
    };

    it('should only try sendgrid for template-only sends', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 202,
        messageId: 'sg-tmpl',
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(templatePayload);

      expect(result.success).toBe(true);
      expect(result.provider).toBe('sendgrid');
      expect(ses.send).not.toHaveBeenCalled();
    });

    it('should fail template-only sends when sendgrid is down', async () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 500,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const result = await pm.send(templatePayload);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Template-only sends require SendGrid, which is currently unavailable');
      expect(ses.send).not.toHaveBeenCalled();
    });
  });

  describe('getHealthStatus', () => {
    it('should report all providers as healthy initially', () => {
      const sg = createMockProvider('sendgrid', async () => ({
        statusCode: 202,
        provider: 'sendgrid',
      }));
      const ses = createMockProvider('ses', async () => ({
        statusCode: 200,
        provider: 'ses',
      }));
      const pm = new ProviderManager([sg, ses]);

      const health = pm.getHealthStatus();

      expect(health).toHaveLength(2);
      expect(health[0].provider).toBe('sendgrid');
      expect(health[0].healthy).toBe(true);
      expect(health[0].consecutiveFailures).toBe(0);
      expect(health[1].provider).toBe('ses');
      expect(health[1].healthy).toBe(true);
    });
  });
});
