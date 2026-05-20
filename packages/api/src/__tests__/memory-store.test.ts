import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryStore } from '../storage/memory-store.js';
import type { SendLogEntry, StoredWebhookEvent } from '@notification-service/shared';

function makeSendEntry(id: string, overrides?: Partial<SendLogEntry>): SendLogEntry {
  return {
    id,
    request: { personalizations: [{ to: [{ email: 'test@example.com' }] }], from: { email: 'sender@test.com' } } as any,
    status: 'forwarded',
    recipients: ['test@example.com'],
    from: 'sender@test.com',
    subject: 'Test',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    events: [],
    ...overrides,
  };
}

describe('MemoryStore', () => {
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore(100);
  });

  it('should log and retrieve a send', async () => {
    const entry = makeSendEntry('send_1');
    await store.logSend(entry);

    const result = await store.getSend('send_1');
    expect(result).toBeDefined();
    expect(result!.id).toBe('send_1');
  });

  it('should list sends in reverse chronological order', async () => {
    await store.logSend(makeSendEntry('send_1'));
    await store.logSend(makeSendEntry('send_2'));
    await store.logSend(makeSendEntry('send_3'));

    const result = await store.listSends(1, 10);
    expect(result.data.length).toBe(3);
    expect(result.data[0].id).toBe('send_3');
    expect(result.data[2].id).toBe('send_1');
  });

  it('should update a send entry', async () => {
    await store.logSend(makeSendEntry('send_1'));
    await store.updateSend('send_1', { status: 'delivered' });

    const result = await store.getSend('send_1');
    expect(result!.status).toBe('delivered');
  });

  it('should enforce max entries with ring buffer', async () => {
    const smallStore = new MemoryStore(3);
    await smallStore.logSend(makeSendEntry('send_1'));
    await smallStore.logSend(makeSendEntry('send_2'));
    await smallStore.logSend(makeSendEntry('send_3'));
    await smallStore.logSend(makeSendEntry('send_4'));

    const result = await smallStore.listSends(1, 10);
    expect(result.total).toBe(3);
    expect(await smallStore.getSend('send_1')).toBeUndefined();
    expect(await smallStore.getSend('send_4')).toBeDefined();
  });

  it('should paginate correctly', async () => {
    for (let i = 1; i <= 5; i++) {
      await store.logSend(makeSendEntry(`send_${i}`));
    }

    const page1 = await store.listSends(1, 2);
    expect(page1.data.length).toBe(2);
    expect(page1.total).toBe(5);
    expect(page1.totalPages).toBe(3);

    const page3 = await store.listSends(3, 2);
    expect(page3.data.length).toBe(1);
  });

  it('should search traces by query, recipient, status, and provider', async () => {
    await store.logSend(makeSendEntry('send_receipt', {
      provider: 'sendgrid',
      subject: 'Invoice Receipt',
      recipients: ['finance@example.com'],
      status: 'delivered',
    }));
    await store.logSend(makeSendEntry('send_welcome', {
      provider: 'postmark',
      subject: 'Welcome',
      recipients: ['new-user@example.com'],
      status: 'forwarded',
    }));

    const textMatch = await store.searchTraces({ page: 1, pageSize: 10, q: 'invoice' });
    expect(textMatch.total).toBe(1);
    expect(textMatch.data[0].id).toBe('send_receipt');

    const recipientMatch = await store.searchTraces({ page: 1, pageSize: 10, email: 'new-user' });
    expect(recipientMatch.total).toBe(1);
    expect(recipientMatch.data[0].id).toBe('send_welcome');

    const statusProviderMatch = await store.searchTraces({
      page: 1,
      pageSize: 10,
      status: 'delivered',
      provider: 'sendgrid',
    });
    expect(statusProviderMatch.total).toBe(1);
    expect(statusProviderMatch.data[0].id).toBe('send_receipt');
  });

  it('should search filtered recipients, from address, template id, provider ids, and date ranges', async () => {
    await store.logSend(makeSendEntry('send_old', {
      provider: 'sendgrid',
      providerMessageId: 'sg-old-123',
      subject: 'Old notice',
      recipients: ['kept@example.com'],
      filteredRecipients: ['blocked@example.com'],
      from: 'Billing@Example.com',
      templateId: 'd-old-template',
      createdAt: '2026-01-01T10:00:00.000Z',
    }));
    await store.logSend(makeSendEntry('send_new', {
      provider: 'postmark',
      providerMessageId: 'pm-new-456',
      subject: 'New notice',
      recipients: ['new@example.com'],
      from: 'alerts@example.com',
      templateId: 'd-new-template',
      createdAt: '2026-01-02T10:00:00.000Z',
    }));

    const filteredRecipientMatch = await store.searchTraces({ page: 1, pageSize: 10, email: 'BLOCKED' });
    expect(filteredRecipientMatch.total).toBe(1);
    expect(filteredRecipientMatch.data[0].id).toBe('send_old');

    const fromMatch = await store.searchTraces({ page: 1, pageSize: 10, from: 'billing@example' });
    expect(fromMatch.total).toBe(1);
    expect(fromMatch.data[0].id).toBe('send_old');

    const templateMatch = await store.searchTraces({ page: 1, pageSize: 10, templateId: 'new-template' });
    expect(templateMatch.total).toBe(1);
    expect(templateMatch.data[0].id).toBe('send_new');

    const providerMessageMatch = await store.searchTraces({ page: 1, pageSize: 10, q: 'PM-NEW' });
    expect(providerMessageMatch.total).toBe(1);
    expect(providerMessageMatch.data[0].id).toBe('send_new');

    const dateRangeMatch = await store.searchTraces({
      page: 1,
      pageSize: 10,
      dateFrom: '2026-01-02T00:00:00.000Z',
      dateTo: '2026-01-02T23:59:59.999Z',
    });
    expect(dateRangeMatch.total).toBe(1);
    expect(dateRangeMatch.data[0].id).toBe('send_new');
  });

  it('should log events and correlate to sends', async () => {
    await store.logSend(makeSendEntry('send_1'));

    const event: StoredWebhookEvent = {
      id: 'evt_1',
      sendId: 'send_1',
      event: { email: 'test@example.com', event: 'delivered', timestamp: Date.now() / 1000, sg_event_id: 'sg1' },
      receivedAt: new Date().toISOString(),
    };
    await store.logEvent(event);

    const send = await store.getSend('send_1');
    expect(send!.events.length).toBe(1);
    expect(send!.status).toBe('delivered');
  });

  it('should ignore duplicate webhook events', async () => {
    await store.logSend(makeSendEntry('send_1'));

    const event: StoredWebhookEvent = {
      id: 'evt_duplicate',
      sendId: 'send_1',
      event: { email: 'test@example.com', event: 'delivered', timestamp: Date.now() / 1000, sg_event_id: 'sg1' },
      receivedAt: new Date().toISOString(),
    };

    await store.logEvent(event);
    await store.logEvent(event);

    const send = await store.getSend('send_1');
    const events = await store.listEvents(1, 10);

    expect(send!.events).toHaveLength(1);
    expect(events.total).toBe(1);
  });

  it('should manage preferences', async () => {
    await store.setPreference({
      email: 'test@example.com',
      optedOut: true,
      updatedAt: new Date().toISOString(),
    });

    const pref = await store.getPreference('test@example.com');
    expect(pref).toBeDefined();
    expect(pref!.optedOut).toBe(true);

    const list = await store.listPreferences(1, 10);
    expect(list.total).toBe(1);
  });

  it('should compute stats', async () => {
    await store.logSend(makeSendEntry('s1', { status: 'delivered' }));
    await store.logSend(makeSendEntry('s2', { status: 'bounced' }));
    await store.logSend(makeSendEntry('s3', { status: 'dry_run' }));

    const stats = await store.getStats();
    expect(stats.totalSent).toBe(3);
    expect(stats.totalDelivered).toBe(1);
    expect(stats.totalBounced).toBe(1);
    expect(stats.totalDryRun).toBe(1);
  });
});
