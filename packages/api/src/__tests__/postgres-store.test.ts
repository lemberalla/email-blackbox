import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EmailTrace, StoredWebhookEvent } from '@notification-service/shared';
import { PostgresStore } from '../storage/postgres-store.js';

const databaseUrl = process.env.PG_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function withSearchPath(url: string, schema: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('options', `-c search_path=${schema}`);
  return parsed.toString();
}

function makeTrace(id: string, overrides: Partial<EmailTrace> = {}): EmailTrace {
  const now = new Date().toISOString();
  const recipients = overrides.recipients ?? [`${id}@example.com`];

  return {
    id,
    request: {
      personalizations: [{ to: recipients.map(email => ({ email })) }],
      from: { email: overrides.from ?? 'sender@example.com' },
      subject: overrides.subject ?? 'Postgres store test',
      content: [{ type: 'text/plain', value: 'Hello' }],
    },
    status: 'forwarded',
    provider: 'sendgrid',
    providerMessageId: `${id}-provider`,
    providerStatusCode: 202,
    recipients,
    subject: 'Postgres store test',
    from: 'sender@example.com',
    createdAt: now,
    updatedAt: now,
    events: [],
    ...overrides,
  };
}

describePostgres('PostgresStore', () => {
  let setupPool: pg.Pool;
  let queryPool: pg.Pool;
  let store: PostgresStore;
  let schema: string;

  beforeAll(async () => {
    schema = `ns_test_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    setupPool = new pg.Pool({ connectionString: databaseUrl! });
    await setupPool.query(`CREATE SCHEMA ${quoteIdentifier(schema)}`);

    const scopedUrl = withSearchPath(databaseUrl!, schema);
    queryPool = new pg.Pool({ connectionString: scopedUrl });
    store = new PostgresStore(scopedUrl);
    await store.initialize();
  });

  afterAll(async () => {
    await store?.close();
    await queryPool?.end();

    if (setupPool && schema) {
      await setupPool.query(`DROP SCHEMA IF EXISTS ${quoteIdentifier(schema)} CASCADE`);
      await setupPool.end();
    }
  });

  it('runs versioned migrations once', async () => {
    await store.initialize();

    const result = await queryPool.query<{ version: number; name: string }>(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(result.rows).toEqual([{ version: 1, name: 'create trace storage' }]);
  });

  it('persists and queries traces, events, preferences, and stats', async () => {
    await store.logTrace(makeTrace('trace_invoice', {
      subject: 'Invoice Receipt',
      recipients: ['finance@example.com'],
      provider: 'sendgrid',
      status: 'forwarded',
    }));
    await store.logTrace(makeTrace('trace_welcome', {
      subject: 'Welcome',
      recipients: ['new-user@example.com'],
      provider: 'postmark',
      status: 'forwarded',
    }));

    const textMatch = await store.searchTraces({ page: 1, pageSize: 10, q: 'invoice' });
    expect(textMatch.total).toBe(1);
    expect(textMatch.data[0].id).toBe('trace_invoice');

    const recipientMatch = await store.searchTraces({ page: 1, pageSize: 10, email: 'new-user' });
    expect(recipientMatch.total).toBe(1);
    expect(recipientMatch.data[0].id).toBe('trace_welcome');

    const providerMatch = await store.searchTraces({
      page: 1,
      pageSize: 10,
      provider: 'sendgrid',
      status: 'forwarded',
    });
    expect(providerMatch.total).toBe(1);
    expect(providerMatch.data[0].id).toBe('trace_invoice');

    const event: StoredWebhookEvent = {
      id: 'evt_delivered',
      sendId: 'trace_invoice',
      event: {
        email: 'finance@example.com',
        event: 'delivered',
        timestamp: Math.floor(Date.now() / 1000),
        sg_event_id: 'sg-delivered-1',
      },
      receivedAt: new Date().toISOString(),
    };
    await store.logEvent(event);

    const updatedTrace = await store.getTrace('trace_invoice');
    expect(updatedTrace?.status).toBe('delivered');
    expect(updatedTrace?.events).toHaveLength(1);

    await store.setPreference({
      email: 'finance@example.com',
      optedOut: true,
      categories: ['billing'],
      updatedAt: new Date().toISOString(),
    });
    const preference = await store.getPreference('finance@example.com');
    expect(preference?.optedOut).toBe(true);

    const stats = await store.getStats();
    expect(stats.totalSent).toBe(2);
    expect(stats.totalDelivered).toBe(1);
  });
});
