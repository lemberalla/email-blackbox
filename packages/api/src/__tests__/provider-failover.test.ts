import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';

// Mock fetch globally to intercept provider HTTP calls
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// Mock AWS SDK
vi.mock('@aws-sdk/client-sesv2', () => {
  const mockSend = vi.fn();
  return {
    SESv2Client: vi.fn(function SESv2ClientMock() {
      return { send: mockSend };
    }),
    SendEmailCommand: vi.fn(function SendEmailCommandMock(input: unknown) {
      return { input };
    }),
    _getMockSend: () => mockSend,
  };
});

vi.stubEnv('API_KEYS', 'test-key-123');
vi.stubEnv('ADMIN_API_KEY', 'admin-key-123');
vi.stubEnv('SENDGRID_API_KEY', 'sendgrid-test-key');
vi.stubEnv('DRY_RUN', 'false');
vi.stubEnv('LOG_DIR', '/tmp/ns-test-failover');
vi.stubEnv('PROVIDER_ORDER', 'sendgrid,postmark');
vi.stubEnv('POSTMARK_SERVER_TOKEN', 'pm-test');
vi.stubEnv('PROVIDER_MAX_FAILURES', '2');
vi.stubEnv('PROVIDER_COOLDOWN_MS', '1000');
vi.stubEnv('STORAGE_DRIVER', 'jsonl');
vi.stubEnv('DATABASE_URL', '');

import { buildServer } from '../server.js';

const validPayload = {
  personalizations: [{ to: [{ email: 'test@example.com' }] }],
  from: { email: 'sender@example.com' },
  subject: 'Test',
  content: [{ type: 'text/plain', value: 'Hello' }],
};

describe('Provider failover integration', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    fs.rmSync('/tmp/ns-test-failover', { recursive: true, force: true });
    mockFetch.mockReset();
    app = await buildServer();
  });

  it('should send through SendGrid when it succeeds', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 202,
      headers: new Headers({ 'x-message-id': 'sg-msg-1' }),
    });

    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    expect(res.statusCode).toBe(202);
    expect(res.headers['x-message-id']).toBe('sg-msg-1');

    // Verify the call went to SendGrid
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toContain('sendgrid.com');
  });

  it('should failover to Postmark when SendGrid returns 500', async () => {
    // First call (SendGrid) fails
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers(),
    });
    // Second call (Postmark) succeeds
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ MessageID: 'pm-msg-1' }),
    });

    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    expect(res.statusCode).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0][0]).toContain('sendgrid.com');
    expect(mockFetch.mock.calls[1][0]).toContain('postmarkapp.com');
  });

  it('should failover to Postmark when SendGrid returns 403', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      headers: new Headers(),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ MessageID: 'pm-msg-2' }),
    });

    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    expect(res.statusCode).toBe(200);
  });

  it('should return 502 when all providers fail', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers(),
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    });

    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    expect(res.statusCode).toBe(502);
    const body = JSON.parse(res.payload);
    expect(body.errors[0].message).toBe('All providers failed');
  });

  it('should log provider attempts in send detail', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers(),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ MessageID: 'pm-logged' }),
    });

    await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    // Check the send log
    const logsRes = await app.inject({
      method: 'GET',
      url: '/api/logs',
      headers: { authorization: 'Bearer admin-key-123' },
    });

    const logs = JSON.parse(logsRes.payload);
    expect(logs.data[0].provider).toBe('postmark');
    expect(logs.data[0].providerAttempts).toHaveLength(2);
    expect(logs.data[0].providerAttempts[0].provider).toBe('sendgrid');
    expect(logs.data[0].providerAttempts[0].statusCode).toBe(500);
    expect(logs.data[0].providerAttempts[1].provider).toBe('postmark');
    expect(logs.data[0].providerAttempts[1].statusCode).toBe(200);
  });

  it('should show provider health via admin API', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/providers/health',
      headers: { authorization: 'Bearer admin-key-123' },
    });

    expect(res.statusCode).toBe(200);
    const health = JSON.parse(res.payload);
    expect(health).toHaveLength(2);
    expect(health[0].provider).toBe('sendgrid');
    expect(health[0].healthy).toBe(true);
    expect(health[1].provider).toBe('postmark');
    expect(health[1].healthy).toBe(true);
  });

  it('should still work in DRY_RUN mode', async () => {
    vi.stubEnv('DRY_RUN', 'true');
    const dryApp = await buildServer();

    const res = await dryApp.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    expect(res.statusCode).toBe(202);
    expect(mockFetch).not.toHaveBeenCalled();

    vi.stubEnv('DRY_RUN', 'false');
  });
});
