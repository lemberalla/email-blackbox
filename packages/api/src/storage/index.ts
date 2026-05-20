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
import { MemoryStore } from './memory-store.js';
import { FileLogger } from './file-logger.js';
import { PostgresStore } from './postgres-store.js';

/**
 * CompositeStore — writes traces to both MemoryStore and FileLogger,
 * reads from MemoryStore (fast, in-memory).
 */
export class CompositeStore implements INotificationStore {
  private memory: MemoryStore;
  private file: FileLogger;

  constructor(maxEntries: number, logDir: string) {
    this.memory = new MemoryStore(maxEntries);
    this.file = new FileLogger(logDir);
    this.memory.hydrate(this.file.readSnapshot());
  }

  async logTrace(trace: EmailTrace): Promise<void> {
    await Promise.all([this.memory.logTrace(trace), this.file.logTrace(trace)]);
  }

  async updateTrace(id: string, updates: Partial<EmailTrace>): Promise<void> {
    await Promise.all([this.memory.updateTrace(id, updates), this.file.updateTrace(id, updates)]);
  }

  async getTrace(id: string): Promise<EmailTrace | undefined> {
    return this.memory.getTrace(id);
  }

  async listTraces(page: number, pageSize: number): Promise<PaginatedResult<EmailTrace>> {
    return this.memory.listTraces(page, pageSize);
  }

  async searchTraces(query: TraceSearchQuery): Promise<PaginatedResult<EmailTrace>> {
    return this.memory.searchTraces(query);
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
    await Promise.all([this.memory.logEvent(event), this.file.logEvent(event)]);
  }

  async listEvents(page: number, pageSize: number): Promise<PaginatedResult<StoredWebhookEvent>> {
    return this.memory.listEvents(page, pageSize);
  }

  async getEventsForSend(sendId: string): Promise<StoredWebhookEvent[]> {
    return this.memory.getEventsForSend(sendId);
  }

  async getPreference(email: string): Promise<NotificationPreference | undefined> {
    return this.memory.getPreference(email);
  }

  async setPreference(pref: NotificationPreference): Promise<void> {
    await Promise.all([this.memory.setPreference(pref), this.file.setPreference(pref)]);
  }

  async listPreferences(page: number, pageSize: number): Promise<PaginatedResult<NotificationPreference>> {
    return this.memory.listPreferences(page, pageSize);
  }

  async getStats(): Promise<StatsSnapshot> {
    return this.memory.getStats();
  }
}

export interface StoreOptions {
  storageDriver: 'jsonl' | 'postgres';
  memoryStoreMax: number;
  logDir: string;
  databaseUrl: string;
}

export async function createStore(options: StoreOptions): Promise<INotificationStore> {
  if (options.storageDriver === 'postgres') {
    if (!options.databaseUrl) {
      throw new Error('DATABASE_URL is required when STORAGE_DRIVER=postgres');
    }

    const store = new PostgresStore(options.databaseUrl);
    await store.initialize();
    return store;
  }

  return new CompositeStore(options.memoryStoreMax, options.logDir);
}

export { MemoryStore } from './memory-store.js';
export { FileLogger } from './file-logger.js';
export { PostgresStore } from './postgres-store.js';
