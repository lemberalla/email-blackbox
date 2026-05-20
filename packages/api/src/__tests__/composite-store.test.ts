import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CompositeStore } from '../storage/index.js';
import type { EmailTrace, NotificationPreference, StoredWebhookEvent } from '@notification-service/shared';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns-composite-store-'));
  tempDirs.push(dir);
  return dir;
}

function makeTrace(id: string, overrides?: Partial<EmailTrace>): EmailTrace {
  const now = new Date().toISOString();
  return {
    id,
    request: {
      personalizations: [{ to: [{ email: 'user@example.com' }] }],
      from: { email: 'sender@example.com' },
      subject: 'Trace test',
      content: [{ type: 'text/plain', value: 'Hello' }],
    },
    status: 'forwarded',
    recipients: ['user@example.com'],
    subject: 'Trace test',
    from: 'sender@example.com',
    createdAt: now,
    updatedAt: now,
    events: [],
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('CompositeStore durability', () => {
  it('rehydrates traces, events, preferences, and stats from JSONL logs', async () => {
    const logDir = makeTempDir();
    const trace = makeTrace('trace_1');
    const event: StoredWebhookEvent = {
      id: 'evt_1',
      sendId: trace.id,
      event: {
        email: 'user@example.com',
        event: 'delivered',
        timestamp: Math.floor(Date.now() / 1000),
        sg_event_id: 'sg_evt_1',
      },
      receivedAt: new Date().toISOString(),
    };
    const preference: NotificationPreference = {
      email: 'user@example.com',
      optedOut: true,
      updatedAt: new Date().toISOString(),
    };

    const firstStore = new CompositeStore(100, logDir);
    await firstStore.logTrace(trace);
    await firstStore.logEvent(event);
    await firstStore.setPreference(preference);

    const rehydratedStore = new CompositeStore(100, logDir);
    const rehydratedTrace = await rehydratedStore.getTrace(trace.id);
    const rehydratedEvents = await rehydratedStore.listEvents(1, 10);
    const rehydratedPreference = await rehydratedStore.getPreference(preference.email);
    const stats = await rehydratedStore.getStats();

    expect(rehydratedTrace).toBeDefined();
    expect(rehydratedTrace!.status).toBe('delivered');
    expect(rehydratedTrace!.events).toHaveLength(1);
    expect(rehydratedTrace!.events[0].id).toBe(event.id);
    expect(rehydratedEvents.total).toBe(1);
    expect(rehydratedPreference).toEqual(preference);
    expect(stats.totalSent).toBe(1);
    expect(stats.totalDelivered).toBe(1);
  });

  it('applies trace updates during rehydration', async () => {
    const logDir = makeTempDir();
    const firstStore = new CompositeStore(100, logDir);

    await firstStore.logTrace(makeTrace('trace_1', { status: 'pending' }));
    await firstStore.updateTrace('trace_1', { status: 'failed', error: 'provider timeout' });

    const rehydratedStore = new CompositeStore(100, logDir);
    const rehydratedTrace = await rehydratedStore.getTrace('trace_1');

    expect(rehydratedTrace?.status).toBe('failed');
    expect(rehydratedTrace?.error).toBe('provider timeout');
  });
});
