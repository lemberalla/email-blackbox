import type { EmailTrace, NotificationPreference, StoredWebhookEvent } from '@email-blackbox/shared';

export interface TraceUpdateRecord {
  id: string;
  updates: Partial<EmailTrace>;
  updatedAt: string;
}

export interface StorageSnapshot {
  traces: EmailTrace[];
  traceUpdates: TraceUpdateRecord[];
  events: StoredWebhookEvent[];
  preferences: NotificationPreference[];
}
