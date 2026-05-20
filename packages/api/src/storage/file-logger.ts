import fs from 'node:fs';
import path from 'node:path';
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
import type { StorageSnapshot, TraceUpdateRecord } from './snapshot.js';

export class FileLogger implements INotificationStore {
  private logDir: string;

  constructor(logDir: string) {
    this.logDir = logDir;
    fs.mkdirSync(logDir, { recursive: true });
  }

  private getDateStr(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private appendLine(prefix: string, data: unknown): void {
    const file = path.join(this.logDir, `${prefix}-${this.getDateStr()}.jsonl`);
    fs.appendFileSync(file, JSON.stringify(data) + '\n');
  }

  private readLines<T>(prefix: string): T[] {
    const files = fs
      .readdirSync(this.logDir)
      .filter(file => file.startsWith(`${prefix}-`) && file.endsWith('.jsonl'))
      .sort();
    const records: T[] = [];

    for (const file of files) {
      const fullPath = path.join(this.logDir, file);
      const lines = fs.readFileSync(fullPath, 'utf8').split('\n');

      for (const [index, line] of lines.entries()) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        try {
          records.push(JSON.parse(trimmed) as T);
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err);
          throw new Error(`Invalid JSON in ${fullPath}:${index + 1}: ${detail}`);
        }
      }
    }

    return records;
  }

  readSnapshot(): StorageSnapshot {
    const traces = [
      ...this.readLines<EmailTrace>('sends'),
      ...this.readLines<EmailTrace>('traces'),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const traceUpdates = [
      ...this.readLines<TraceUpdateRecord>('send-updates'),
      ...this.readLines<TraceUpdateRecord>('trace-updates'),
    ].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));

    const events = this
      .readLines<StoredWebhookEvent>('events')
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));

    const preferences = this
      .readLines<NotificationPreference>('preferences')
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));

    return { traces, traceUpdates, events, preferences };
  }

  async logTrace(trace: EmailTrace): Promise<void> {
    this.appendLine('traces', trace);
  }

  async updateTrace(id: string, updates: Partial<EmailTrace>): Promise<void> {
    this.appendLine('trace-updates', { id, updates, updatedAt: new Date().toISOString() });
  }

  async logSend(entry: SendLogEntry): Promise<void> {
    return this.logTrace(entry);
  }

  async updateSend(id: string, updates: Partial<SendLogEntry>): Promise<void> {
    return this.updateTrace(id, updates);
  }

  async logEvent(event: StoredWebhookEvent): Promise<void> {
    this.appendLine('events', event);
  }

  // FileLogger is append-only — read operations return empty results.
  // MemoryStore handles reads; FileLogger provides durability.
  async getTrace(_id: string): Promise<EmailTrace | undefined> {
    return undefined;
  }

  async listTraces(_page: number, _pageSize: number): Promise<PaginatedResult<EmailTrace>> {
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  }

  async searchTraces(_query: TraceSearchQuery): Promise<PaginatedResult<EmailTrace>> {
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  }

  async getSend(_id: string): Promise<SendLogEntry | undefined> {
    return undefined;
  }

  async listSends(_page: number, _pageSize: number): Promise<PaginatedResult<SendLogEntry>> {
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  }

  async searchSends(_query: TraceSearchQuery): Promise<PaginatedResult<SendLogEntry>> {
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  }

  async listEvents(_page: number, _pageSize: number): Promise<PaginatedResult<StoredWebhookEvent>> {
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  }

  async getEventsForSend(_sendId: string): Promise<StoredWebhookEvent[]> {
    return [];
  }

  async getPreference(_email: string): Promise<NotificationPreference | undefined> {
    return undefined;
  }

  async setPreference(pref: NotificationPreference): Promise<void> {
    this.appendLine('preferences', pref);
  }

  async listPreferences(_page: number, _pageSize: number): Promise<PaginatedResult<NotificationPreference>> {
    return { data: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
  }

  async getStats(): Promise<StatsSnapshot> {
    return {
      totalSent: 0, totalDelivered: 0, totalBounced: 0, totalDropped: 0,
      totalFiltered: 0, totalOpened: 0, totalClicked: 0, totalFailed: 0, totalDryRun: 0,
      last24h: { sent: 0, delivered: 0, bounced: 0, failed: 0 },
    };
  }
}
