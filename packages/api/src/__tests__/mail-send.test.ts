import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import { buildServer } from '../server.js';
import type { FastifyInstance } from 'fastify';

// Mock env before config loads
vi.stubEnv('API_KEYS', 'test-key-123');
vi.stubEnv('ADMIN_API_KEY', 'admin-key-123');
vi.stubEnv('SENDGRID_API_KEY', 'sendgrid-test-key');
vi.stubEnv('DRY_RUN', 'true');
vi.stubEnv('LOG_DIR', '/tmp/ns-test-logs');
vi.stubEnv('STORAGE_DRIVER', 'jsonl');
vi.stubEnv('DATABASE_URL', '');

describe('POST /v3/mail/send', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    fs.rmSync('/tmp/ns-test-logs', { recursive: true, force: true });
    app = await buildServer();
  });

  const validPayload = {
    personalizations: [{ to: [{ email: 'test@example.com' }] }],
    from: { email: 'sender@example.com' },
    subject: 'Test',
    content: [{ type: 'text/plain', value: 'Hello' }],
  };

  it('should reject requests without auth', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      payload: validPayload,
    });
    expect(res.statusCode).toBe(401);
  });

  it('should reject invalid API keys', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer wrong-key' },
      payload: validPayload,
    });
    expect(res.statusCode).toBe(403);
  });

  it('should reject invalid payloads', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: { from: { email: 'sender@test.com' } },
    });
    expect(res.statusCode).toBe(400);
  });

  it('should accept valid payload in DRY_RUN mode', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });
    expect(res.statusCode).toBe(202);
  });

  it('should rate limit send attempts by bearer token', async () => {
    vi.stubEnv('RATE_LIMIT_SEND_MAX', '1');
    vi.stubEnv('RATE_LIMIT_WINDOW_MS', '60000');
    fs.rmSync('/tmp/ns-test-logs', { recursive: true, force: true });
    const limitedApp = await buildServer();

    const first = await limitedApp.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });
    expect(first.statusCode).toBe(202);

    const second = await limitedApp.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });
    expect(second.statusCode).toBe(429);
    expect(second.headers['retry-after']).toBeDefined();

    vi.stubEnv('RATE_LIMIT_SEND_MAX', '120');
    vi.stubEnv('RATE_LIMIT_WINDOW_MS', '60000');
  });

  it('should log the send and make it retrievable', async () => {
    await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: validPayload,
    });

    const logsRes = await app.inject({
      method: 'GET',
      url: '/api/logs',
      headers: { authorization: 'Bearer admin-key-123' },
    });

    expect(logsRes.statusCode).toBe(200);
    const logs = JSON.parse(logsRes.payload);
    expect(logs.total).toBe(1);
    expect(logs.data[0].status).toBe('dry_run');
    expect(logs.data[0].recipients).toContain('test@example.com');
  });
});

describe('GET /health', () => {
  it('should return ok', async () => {
    const app = await buildServer();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.payload).status).toBe('ok');
  });
});
