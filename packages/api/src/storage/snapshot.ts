import type { EmailTrace, NotificationPreference, StoredWebhookEvent } from '@notification-service/shared';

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
