import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { buildServer } from '../server.js';
import type { FastifyInstance } from 'fastify';

vi.stubEnv('API_KEYS', 'test-key-123');
vi.stubEnv('ADMIN_API_KEY', 'admin-key-123');
vi.stubEnv('SENDGRID_API_KEY', 'sendgrid-test-key');
vi.stubEnv('DRY_RUN', 'true');
vi.stubEnv('LOG_DIR', '/tmp/ns-integration-test-logs');
vi.stubEnv('STORAGE_DRIVER', 'jsonl');
vi.stubEnv('DATABASE_URL', '');
vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', '');
vi.stubEnv('SENDGRID_WEBHOOK_REQUIRE_SIGNATURE', 'false');
vi.stubEnv('SENDGRID_WEBHOOK_MAX_AGE_SECONDS', '600');

function createWebhookSigningFixture(payload: string, timestamp = Math.floor(Date.now() / 1000).toString()) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const signer = crypto.createSign('sha256');
  signer.update(timestamp);
  signer.update(payload);
  signer.end();

  const publicKeyBase64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const signature = signer.sign(privateKey).toString('base64');

  return { publicKeyBase64, signature, timestamp };
}

describe('Integration: send → log → webhook → event correlation', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    fs.rmSync('/tmp/ns-integration-test-logs', { recursive: true, force: true });
    app = await buildServer();
  });

  it('should send email, log it, receive webhook, and correlate', async () => {
    // Step 1: Send an email (dry run)
    const sendRes = await app.inject({
      method: 'POST',
      url: '/v3/mail/send',
      headers: { authorization: 'Bearer test-key-123' },
      payload: {
        personalizations: [{ to: [{ email: 'user@example.com' }] }],
        from: { email: 'noreply@example.com' },
        subject: 'Integration Test',
        content: [{ type: 'text/plain', value: 'Hello from integration test' }],
      },
    });
    expect(sendRes.statusCode).toBe(202);

    // Step 2: Get the send log to find the send ID
    const logsRes = await app.inject({
      method: 'GET',
      url: '/api/logs',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const logs = JSON.parse(logsRes.payload);
    expect(logs.total).toBe(1);
    const sendId = logs.data[0].id;
    expect(sendId).toMatch(/^ns_/);

    // The trace-first API exposes the same captured send.
    const tracesRes = await app.inject({
      method: 'GET',
      url: '/api/traces',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const traces = JSON.parse(tracesRes.payload);
    expect(traces.total).toBe(1);
    expect(traces.data[0].id).toBe(sendId);

    const searchedTracesRes = await app.inject({
      method: 'GET',
      url: '/api/traces?q=Integration&email=user@example.com&status=dry_run',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const searchedTraces = JSON.parse(searchedTracesRes.payload);
    expect(searchedTraces.total).toBe(1);
    expect(searchedTraces.data[0].id).toBe(sendId);

    // Step 3: Simulate a webhook callback with the send ID in custom_args
    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/sendgrid',
      payload: [
        {
          email: 'user@example.com',
          event: 'delivered',
          timestamp: Math.floor(Date.now() / 1000),
          sg_event_id: 'sg_test_123',
          _ns_send_id: sendId,
        },
      ],
    });
    expect(webhookRes.statusCode).toBe(200);

    // Step 4: Verify event was logged
    const eventsRes = await app.inject({
      method: 'GET',
      url: '/api/events',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const events = JSON.parse(eventsRes.payload);
    expect(events.total).toBe(1);
    expect(events.data[0].sendId).toBe(sendId);

    // Step 5: Verify event was correlated to the send
    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/logs/${sendId}`,
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const detail = JSON.parse(detailRes.payload);
    expect(detail.events.length).toBe(1);
    expect(detail.events[0].event.event).toBe('delivered');

    // Step 6: Verify stats
    const statsRes = await app.inject({
      method: 'GET',
      url: '/api/stats',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const stats = JSON.parse(statsRes.payload);
    expect(stats.totalSent).toBe(1);
  });

  it('should sanitize malformed admin pagination query params', async () => {
    const tracesRes = await app.inject({
      method: 'GET',
      url: '/api/traces?page=abc&pageSize=999',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    expect(tracesRes.statusCode).toBe(200);
    const traces = JSON.parse(tracesRes.payload);
    expect(traces.page).toBe(1);
    expect(traces.pageSize).toBe(100);

    const eventsRes = await app.inject({
      method: 'GET',
      url: '/api/events?page=-10&pageSize=not-a-number',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    expect(eventsRes.statusCode).toBe(200);
    const events = JSON.parse(eventsRes.payload);
    expect(events.page).toBe(1);
    expect(events.pageSize).toBe(20);

    const preferencesRes = await app.inject({
      method: 'GET',
      url: '/api/preferences?page=0&pageSize=0',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    expect(preferencesRes.statusCode).toBe(200);
    const preferences = JSON.parse(preferencesRes.payload);
    expect(preferences.page).toBe(1);
    expect(preferences.pageSize).toBe(1);
  });

  it('should reject client API keys on admin routes', async () => {
    const statsRes = await app.inject({
      method: 'GET',
      url: '/api/stats',
      headers: { authorization: 'Bearer test-key-123' },
    });

    expect(statsRes.statusCode).toBe(403);
  });

  it('should fail closed when admin key is not configured', async () => {
    vi.stubEnv('ADMIN_API_KEY', '');
    const noAdminKeyApp = await buildServer();

    const statsRes = await noAdminKeyApp.inject({
      method: 'GET',
      url: '/api/stats',
      headers: { authorization: 'Bearer anything' },
    });

    expect(statsRes.statusCode).toBe(503);
    vi.stubEnv('ADMIN_API_KEY', 'admin-key-123');
  });

  it('should manage preferences through the admin API', async () => {
    // Opt out a user
    const optOutRes = await app.inject({
      method: 'PUT',
      url: '/api/preferences',
      headers: { authorization: 'Bearer admin-key-123' },
      payload: { email: 'nomail@test.com', optedOut: true },
    });
    expect(optOutRes.statusCode).toBe(200);

    // List preferences
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/preferences',
      headers: { authorization: 'Bearer admin-key-123' },
    });
    const prefs = JSON.parse(listRes.payload);
    expect(prefs.total).toBe(1);
    expect(prefs.data[0].email).toBe('nomail@test.com');
    expect(prefs.data[0].optedOut).toBe(true);
  });

  it('should accept valid signed SendGrid webhook events', async () => {
    const payload = JSON.stringify([
      {
        email: 'user@example.com',
        event: 'delivered',
        timestamp: Math.floor(Date.now() / 1000),
        sg_event_id: 'sg_signed_123',
      },
    ]);
    const { publicKeyBase64, signature, timestamp } = createWebhookSigningFixture(payload);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', publicKeyBase64);

    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/sendgrid',
      headers: {
        'content-type': 'application/json',
        'x-twilio-email-event-webhook-signature': signature,
        'x-twilio-email-event-webhook-timestamp': timestamp,
      },
      payload,
    });

    expect(webhookRes.statusCode).toBe(200);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', '');
  });

  it('should reject invalid signed SendGrid webhook events', async () => {
    const payload = JSON.stringify([
      {
        email: 'user@example.com',
        event: 'delivered',
        timestamp: Math.floor(Date.now() / 1000),
        sg_event_id: 'sg_invalid_123',
      },
    ]);
    const { publicKeyBase64, signature, timestamp } = createWebhookSigningFixture(payload);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', publicKeyBase64);

    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/sendgrid',
      headers: {
        'content-type': 'application/json',
        'x-twilio-email-event-webhook-signature': signature,
        'x-twilio-email-event-webhook-timestamp': timestamp,
      },
      payload: payload.replace('delivered', 'bounced'),
    });

    expect(webhookRes.statusCode).toBe(401);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', '');
  });

  it('should reject malformed SendGrid webhook signatures', async () => {
    const payload = JSON.stringify([
      {
        email: 'user@example.com',
        event: 'delivered',
        timestamp: Math.floor(Date.now() / 1000),
      },
    ]);
    const { publicKeyBase64, timestamp } = createWebhookSigningFixture(payload);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', publicKeyBase64);

    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/sendgrid',
      headers: {
        'content-type': 'application/json',
        'x-twilio-email-event-webhook-signature': 'not-a-valid-signature',
        'x-twilio-email-event-webhook-timestamp': timestamp,
      },
      payload,
    });

    expect(webhookRes.statusCode).toBe(401);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', '');
  });

  it('should fail closed when SendGrid webhook signatures are required without a public key', async () => {
    vi.stubEnv('SENDGRID_WEBHOOK_REQUIRE_SIGNATURE', 'true');
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', '');

    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/sendgrid',
      payload: [
        {
          email: 'user@example.com',
          event: 'delivered',
          timestamp: Math.floor(Date.now() / 1000),
        },
      ],
    });

    expect(webhookRes.statusCode).toBe(503);
    vi.stubEnv('SENDGRID_WEBHOOK_REQUIRE_SIGNATURE', 'false');
  });

  it('should reject stale signed SendGrid webhook timestamps', async () => {
    const payload = JSON.stringify([
      {
        email: 'user@example.com',
        event: 'delivered',
        timestamp: Math.floor(Date.now() / 1000),
        sg_event_id: 'sg_stale_123',
      },
    ]);
    const staleTimestamp = '1000';
    const { publicKeyBase64, signature } = createWebhookSigningFixture(payload, staleTimestamp);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', publicKeyBase64);

    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/sendgrid',
      headers: {
        'content-type': 'application/json',
        'x-twilio-email-event-webhook-signature': signature,
        'x-twilio-email-event-webhook-timestamp': staleTimestamp,
      },
      payload,
    });

    expect(webhookRes.statusCode).toBe(401);
    vi.stubEnv('SENDGRID_WEBHOOK_PUBLIC_KEY', '');
  });
});
