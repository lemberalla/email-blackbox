const API_BASE = '/api';

function getAdminKey(): string {
  return localStorage.getItem('admin_api_key') || '';
}

export function setAdminKey(key: string) {
  localStorage.setItem('admin_api_key', key);
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getAdminKey()}`,
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.errors?.[0]?.message || `API error: ${res.status}`);
  }

  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return undefined as T;
  }

  return res.json();
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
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

export interface ProviderAttempt {
  provider: string;
  statusCode?: number;
  messageId?: string;
  error?: string;
  durationMs: number;
}

export interface EmailTrace {
  id: string;
  status: string;
  recipients: string[];
  filteredRecipients?: string[];
  subject?: string;
  templateId?: string;
  from: string;
  createdAt: string;
  updatedAt: string;
  provider?: string;
  providerMessageId?: string;
  providerStatusCode?: number;
  providerAttempts?: ProviderAttempt[];
  sendgridMessageId?: string;
  sendgridStatusCode?: number;
  error?: string;
  request: unknown;
  events: StoredWebhookEvent[];
}

export type SendLogEntry = EmailTrace;

export interface TraceSearchFilters {
  q?: string;
  email?: string;
  status?: string;
  provider?: string;
  from?: string;
  templateId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface StoredWebhookEvent {
  id: string;
  sendId?: string;
  event: {
    email: string;
    event: string;
    timestamp: number;
    [key: string]: unknown;
  };
  receivedAt: string;
}

export interface NotificationPreference {
  email: string;
  optedOut: boolean;
  categories?: string[];
  updatedAt: string;
}

export interface ProviderHealth {
  provider: string;
  healthy: boolean;
  consecutiveFailures: number;
  cooldownUntil?: string;
  lastFailure?: string;
  lastSuccess?: string;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    searchParams.set(key, String(value));
  }

  return searchParams.toString();
}

export const api = {
  getStats: () => apiFetch<StatsSnapshot>('/stats'),

  getProviderHealth: () => apiFetch<ProviderHealth[]>('/providers/health'),

  getTraces: (page = 1, pageSize = 20, filters: TraceSearchFilters = {}) =>
    apiFetch<PaginatedResult<EmailTrace>>(`/traces?${buildQuery({ page, pageSize, ...filters })}`),

  getTrace: (id: string) => apiFetch<EmailTrace>(`/traces/${id}`),

  // Backwards-compatible client aliases.
  getLogs: (page = 1, pageSize = 20, filters: TraceSearchFilters = {}) =>
    apiFetch<PaginatedResult<EmailTrace>>(`/traces?${buildQuery({ page, pageSize, ...filters })}`),

  getLog: (id: string) => apiFetch<EmailTrace>(`/traces/${id}`),

  getEvents: (page = 1, pageSize = 20) =>
    apiFetch<PaginatedResult<StoredWebhookEvent>>(`/events?page=${page}&pageSize=${pageSize}`),

  getPreferences: (page = 1, pageSize = 20) =>
    apiFetch<PaginatedResult<NotificationPreference>>(`/preferences?page=${page}&pageSize=${pageSize}`),

  setPreference: (pref: { email: string; optedOut: boolean; categories?: string[] }) =>
    apiFetch<NotificationPreference>('/preferences', {
      method: 'PUT',
      body: JSON.stringify(pref),
    }),
};
