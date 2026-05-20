import type { SendGridMailSendRequest } from './sendgrid.js';
import type { StoredWebhookEvent } from './webhook-events.js';
import type { ProviderName, ProviderAttempt } from './provider.js';

export type TraceStatus =
  | 'captured'
  | 'pending'
  | 'forwarded'
  | 'delivered'
  | 'bounced'
  | 'dropped'
  | 'filtered'
  | 'dry_run'
  | 'failed'
  | 'unknown';

/** @deprecated Use TraceStatus instead. */
export type SendStatus = TraceStatus;

export interface EmailTrace {
  /** Internal trace id, also injected into provider metadata as _ns_send_id. */
  id: string;
  request: SendGridMailSendRequest;
  status: TraceStatus;
  provider?: ProviderName;
  providerMessageId?: string;
  providerStatusCode?: number;
  providerAttempts?: ProviderAttempt[];
  /** @deprecated Use providerMessageId instead */
  sendgridMessageId?: string;
  /** @deprecated Use providerStatusCode instead */
  sendgridStatusCode?: number;
  error?: string;
  recipients: string[];
  filteredRecipients?: string[];
  subject?: string;
  templateId?: string;
  from: string;
  createdAt: string;
  updatedAt: string;
  events: StoredWebhookEvent[];
}

/** @deprecated Use EmailTrace instead. */
export type SendLogEntry = EmailTrace;

export interface NotificationPreference {
  email: string;
  optedOut: boolean;
  categories?: string[];
  updatedAt: string;
}

export interface StatsSnapshot {
  totalSent: number;
  totalDelivered: number;
  totalBounced: number;
  totalDropped: number;
  totalFiltered: number;
  totalOpened: number;
  totalClicked: number;
  totalFailed: number;
  totalDryRun: number;
  last24h: {
    sent: number;
    delivered: number;
    bounced: number;
    failed: number;
  };
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface TraceSearchQuery {
  page: number;
  pageSize: number;
  q?: string;
  email?: string;
  status?: TraceStatus;
  provider?: ProviderName;
  from?: string;
  templateId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface INotificationStore {
  // Email traces
  logTrace(trace: EmailTrace): Promise<void>;
  updateTrace(id: string, updates: Partial<EmailTrace>): Promise<void>;
  getTrace(id: string): Promise<EmailTrace | undefined>;
  listTraces(page: number, pageSize: number): Promise<PaginatedResult<EmailTrace>>;
  searchTraces(query: TraceSearchQuery): Promise<PaginatedResult<EmailTrace>>;

  // Backwards-compatible send log API
  logSend(entry: SendLogEntry): Promise<void>;
  updateSend(id: string, updates: Partial<SendLogEntry>): Promise<void>;
  getSend(id: string): Promise<SendLogEntry | undefined>;
  listSends(page: number, pageSize: number): Promise<PaginatedResult<SendLogEntry>>;
  searchSends(query: TraceSearchQuery): Promise<PaginatedResult<SendLogEntry>>;

  // Webhook events
  logEvent(event: StoredWebhookEvent): Promise<void>;
  listEvents(page: number, pageSize: number): Promise<PaginatedResult<StoredWebhookEvent>>;
  getEventsForSend(sendId: string): Promise<StoredWebhookEvent[]>;

  // Preferences
  getPreference(email: string): Promise<NotificationPreference | undefined>;
  setPreference(pref: NotificationPreference): Promise<void>;
  listPreferences(page: number, pageSize: number): Promise<PaginatedResult<NotificationPreference>>;

  // Stats
  getStats(): Promise<StatsSnapshot>;
}
