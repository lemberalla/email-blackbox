import type {
  INotificationStore,
  EmailTrace,
  SendLogEntry,
  StoredWebhookEvent,
  NotificationPreference,
  PaginatedResult,
  StatsSnapshot,
  TraceSearchQuery,
} from '@notification-service/shared';
import type { StorageSnapshot } from './snapshot.js';

function paginate<T>(items: T[], page: number, pageSize: number): PaginatedResult<T> {
  const total = items.length;
  const totalPages = Math.ceil(total / pageSize);
  const start = (page - 1) * pageSize;
  const data = items.slice(start, start + pageSize);
  return { data, total, page, pageSize, totalPages };
}

function includesText(value: string | undefined, query: string): boolean {
  return value?.toLowerCase().includes(query) ?? false;
}

function hasAddressMatch(addresses: string[] | undefined, query: string): boolean {
  return addresses?.some(address => address.toLowerCase().includes(query)) ?? false;
}

function isOnOrAfter(value: string, min?: string): boolean {
  if (!min) return true;
  const ts = Date.parse(value);
  const minTs = Date.parse(min);
  return Number.isNaN(minTs) || ts >= minTs;
}

function isOnOrBefore(value: string, max?: string): boolean {
  if (!max) return true;
  const ts = Date.parse(value);
  const maxTs = Date.parse(max);
  return Number.isNaN(maxTs) || ts <= maxTs;
}

export class MemoryStore implements INotificationStore {
  private traces: EmailTrace[] = [];
  private events: StoredWebhookEvent[] = [];
  private preferences: Map<string, NotificationPreference> = new Map();
  private traceIndex: Map<string, number> = new Map();
  private eventIds: Set<string> = new Set();
  private maxEntries: number;

  constructor(maxEntries: number = 10000) {
    this.maxEntries = maxEntries;
  }

  hydrate(snapshot: StorageSnapshot): void {
    this.traces = [];
    this.events = [];
    this.preferences = new Map();
    this.traceIndex = new Map();
    this.eventIds = new Set();

    for (const trace of snapshot.traces) {
      this.upsertTrace({ ...trace, events: trace.events ?? [] });
    }

    for (const update of snapshot.traceUpdates) {
      this.applyTraceUpdate(update.id, update.updates, update.updatedAt);
    }

    for (const pref of snapshot.preferences) {
      this.preferences.set(pref.email.toLowerCase(), pref);
    }

    for (const event of snapshot.events) {
      this.appendEvent(event, event.receivedAt);
    }
  }

  private upsertTrace(trace: EmailTrace): void {
    const existingIdx = this.traceIndex.get(trace.id);
    if (existingIdx !== undefined && this.traces[existingIdx]) {
      this.traces[existingIdx] = {
        ...trace,
        events: this.traces[existingIdx].events,
      };
      return;
    }

    if (this.traces.length >= this.maxEntries) {
      const removed = this.traces.shift()!;
      this.traceIndex.delete(removed.id);
      // Reindex
      this.traceIndex.clear();
      this.traces.forEach((s, i) => this.traceIndex.set(s.id, i));
    }
    this.traceIndex.set(trace.id, this.traces.length);
    this.traces.push(trace);
  }

  private applyTraceUpdate(id: string, updates: Partial<EmailTrace>, updatedAt: string): void {
    const idx = this.traceIndex.get(id);
    if (idx !== undefined && this.traces[idx]) {
      Object.assign(this.traces[idx], updates, { updatedAt });
    }
  }

  private appendEvent(event: StoredWebhookEvent, traceUpdatedAt: string = new Date().toISOString()): void {
    if (this.eventIds.has(event.id)) return;

    if (this.events.length >= this.maxEntries) {
      const removed = this.events.shift();
      if (removed) this.eventIds.delete(removed.id);
    }
    this.eventIds.add(event.id);
    this.events.push(event);

    // Correlate event to trace
    if (event.sendId) {
      const idx = this.traceIndex.get(event.sendId);
      if (idx !== undefined && this.traces[idx]) {
        if (!this.traces[idx].events.some(existing => existing.id === event.id)) {
          this.traces[idx].events.push(event);
        }
        // Update status based on event type
        const eventType = event.event.event;
        if (eventType === 'delivered') this.traces[idx].status = 'delivered';
        else if (eventType === 'bounce') this.traces[idx].status = 'bounced';
        else if (eventType === 'dropped') this.traces[idx].status = 'dropped';
        this.traces[idx].updatedAt = traceUpdatedAt;
      }
    }
  }

  async logTrace(trace: EmailTrace): Promise<void> {
    this.upsertTrace(trace);
  }

  async updateTrace(id: string, updates: Partial<EmailTrace>): Promise<void> {
    this.applyTraceUpdate(id, updates, new Date().toISOString());
  }

  async getTrace(id: string): Promise<EmailTrace | undefined> {
    const idx = this.traceIndex.get(id);
    return idx !== undefined ? this.traces[idx] : undefined;
  }

  async listTraces(page: number, pageSize: number): Promise<PaginatedResult<EmailTrace>> {
    return this.searchTraces({ page, pageSize });
  }

  async searchTraces(query: TraceSearchQuery): Promise<PaginatedResult<EmailTrace>> {
    const q = query.q?.trim().toLowerCase();
    const email = query.email?.trim().toLowerCase();
    const from = query.from?.trim().toLowerCase();
    const templateId = query.templateId?.trim().toLowerCase();

    const filtered = this.traces.filter(trace => {
      if (query.status && trace.status !== query.status) return false;
      if (query.provider && trace.provider !== query.provider) return false;
      if (email && !hasAddressMatch(trace.recipients, email) && !hasAddressMatch(trace.filteredRecipients, email)) return false;
      if (from && !includesText(trace.from, from)) return false;
      if (templateId && !includesText(trace.templateId, templateId)) return false;
      if (!isOnOrAfter(trace.createdAt, query.dateFrom) || !isOnOrBefore(trace.createdAt, query.dateTo)) return false;

      if (!q) return true;

      return [
        trace.id,
        trace.subject,
        trace.templateId,
        trace.from,
        trace.provider,
        trace.providerMessageId,
        trace.sendgridMessageId,
        trace.error,
      ].some(value => includesText(value, q)) ||
        hasAddressMatch(trace.recipients, q) ||
        hasAddressMatch(trace.filteredRecipients, q);
    });

    return paginate([...filtered].reverse(), query.page, query.pageSize);
  }

  async logSend(entry: SendLogEntry): Promise<void> {
    return this.logTrace(entry);
  }

  async updateSend(id: string, updates: Partial<SendLogEntry>): Promise<void> {
    return this.updateTrace(id, updates);
  }

  async getSend(id: string): Promise<SendLogEntry | undefined> {
    return this.getTrace(id);
  }

  async listSends(page: number, pageSize: number): Promise<PaginatedResult<SendLogEntry>> {
    return this.listTraces(page, pageSize);
  }

  async searchSends(query: TraceSearchQuery): Promise<PaginatedResult<SendLogEntry>> {
    return this.searchTraces(query);
  }

  async logEvent(event: StoredWebhookEvent): Promise<void> {
    this.appendEvent(event);
  }

  async listEvents(page: number, pageSize: number): Promise<PaginatedResult<StoredWebhookEvent>> {
    const sorted = [...this.events].reverse();
    return paginate(sorted, page, pageSize);
  }

  async getEventsForSend(sendId: string): Promise<StoredWebhookEvent[]> {
    return this.events.filter(e => e.sendId === sendId);
  }

  async getPreference(email: string): Promise<NotificationPreference | undefined> {
    return this.preferences.get(email.toLowerCase());
  }

  async setPreference(pref: NotificationPreference): Promise<void> {
    this.preferences.set(pref.email.toLowerCase(), pref);
  }

  async listPreferences(page: number, pageSize: number): Promise<PaginatedResult<NotificationPreference>> {
    const all = Array.from(this.preferences.values());
    return paginate(all, page, pageSize);
  }

  async getStats(): Promise<StatsSnapshot> {
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;

    let totalDelivered = 0, totalBounced = 0, totalDropped = 0, totalFiltered = 0;
    let totalOpened = 0, totalClicked = 0, totalFailed = 0, totalDryRun = 0;
    let last24hSent = 0, last24hDelivered = 0, last24hBounced = 0, last24hFailed = 0;

    for (const trace of this.traces) {
      const ts = new Date(trace.createdAt).getTime();
      const isRecent = ts >= oneDayAgo;

      if (isRecent) last24hSent++;

      switch (trace.status) {
        case 'delivered':
          totalDelivered++;
          if (isRecent) last24hDelivered++;
          break;
        case 'bounced':
          totalBounced++;
          if (isRecent) last24hBounced++;
          break;
        case 'dropped':
          totalDropped++;
          break;
        case 'filtered':
          totalFiltered++;
          break;
        case 'failed':
          totalFailed++;
          if (isRecent) last24hFailed++;
          break;
        case 'dry_run':
          totalDryRun++;
          break;
      }
    }

    for (const evt of this.events) {
      if (evt.event.event === 'open') totalOpened++;
      if (evt.event.event === 'click') totalClicked++;
    }

    return {
      totalSent: this.traces.length,
      totalDelivered,
      totalBounced,
      totalDropped,
      totalFiltered,
      totalOpened,
      totalClicked,
      totalFailed,
      totalDryRun,
      last24h: {
        sent: last24hSent,
        delivered: last24hDelivered,
        bounced: last24hBounced,
        failed: last24hFailed,
      },
    };
  }
}
