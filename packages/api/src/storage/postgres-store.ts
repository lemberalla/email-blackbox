import pg from 'pg';
import type {
  EmailTrace,
  INotificationStore,
  NotificationPreference,
  PaginatedResult,
  ProviderAttempt,
  ProviderName,
  SendGridMailSendRequest,
  SendLogEntry,
  StatsSnapshot,
  StoredWebhookEvent,
  TraceSearchQuery,
  TraceStatus,
} from '@notification-service/shared';
import { runPostgresMigrations } from './postgres-migrations.js';

interface TraceRow {
  id: string;
  status: TraceStatus;
  provider: ProviderName | null;
  provider_message_id: string | null;
  provider_status_code: number | null;
  sendgrid_message_id: string | null;
  sendgrid_status_code: number | null;
  error: string | null;
  recipients: string[];
  filtered_recipients: string[];
  subject: string | null;
  template_id: string | null;
  from_email: string;
  request: SendGridMailSendRequest;
  provider_attempts: ProviderAttempt[];
  created_at: Date | string;
  updated_at: Date | string;
}

interface EventRow {
  id: string;
  trace_id: string | null;
  payload: StoredWebhookEvent['event'];
  received_at: Date | string;
}

interface PreferenceRow {
  email: string;
  opted_out: boolean;
  categories: string[] | null;
  updated_at: Date | string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function optional<T>(value: T | null): T | undefined {
  return value ?? undefined;
}

function paginate<T>(data: T[], total: number, page: number, pageSize: number): PaginatedResult<T> {
  return {
    data,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function eventStatus(eventType: string): TraceStatus | undefined {
  if (eventType === 'delivered') return 'delivered';
  if (eventType === 'bounce') return 'bounced';
  if (eventType === 'dropped') return 'dropped';
  return undefined;
}

function eventTimestamp(event: StoredWebhookEvent): string | null {
  const timestamp = event.event.timestamp;
  if (typeof timestamp !== 'number') return null;
  return new Date(timestamp * 1000).toISOString();
}

function providerEventId(event: StoredWebhookEvent): string | null {
  const candidate = event.event.sg_event_id ?? event.event.message_id ?? event.event.MessageID;
  return typeof candidate === 'string' && candidate ? candidate : null;
}

function rowToTrace(row: TraceRow, events: StoredWebhookEvent[] = []): EmailTrace {
  return {
    id: row.id,
    request: row.request,
    status: row.status,
    provider: optional(row.provider),
    providerMessageId: optional(row.provider_message_id),
    providerStatusCode: optional(row.provider_status_code),
    providerAttempts: row.provider_attempts ?? [],
    sendgridMessageId: optional(row.sendgrid_message_id),
    sendgridStatusCode: optional(row.sendgrid_status_code),
    error: optional(row.error),
    recipients: row.recipients ?? [],
    filteredRecipients: row.filtered_recipients.length > 0 ? row.filtered_recipients : undefined,
    subject: optional(row.subject),
    templateId: optional(row.template_id),
    from: row.from_email,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
    events,
  };
}

function rowToEvent(row: EventRow): StoredWebhookEvent {
  return {
    id: row.id,
    sendId: optional(row.trace_id),
    event: row.payload,
    receivedAt: toIsoString(row.received_at),
  };
}

function rowToPreference(row: PreferenceRow): NotificationPreference {
  return {
    email: row.email,
    optedOut: row.opted_out,
    categories: row.categories ?? undefined,
    updatedAt: toIsoString(row.updated_at),
  };
}

export class PostgresStore implements INotificationStore {
  private pool: pg.Pool;

  constructor(databaseUrl: string) {
    this.pool = new pg.Pool({ connectionString: databaseUrl });
  }

  async initialize(): Promise<void> {
    await runPostgresMigrations(this.pool);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async logTrace(trace: EmailTrace): Promise<void> {
    await this.pool.query(
      `
        INSERT INTO email_traces (
          id, status, provider, provider_message_id, provider_status_code,
          sendgrid_message_id, sendgrid_status_code, error, recipients,
          filtered_recipients, subject, template_id, from_email, request,
          provider_attempts, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9::jsonb,
          $10::jsonb, $11, $12, $13, $14::jsonb,
          $15::jsonb, $16, $17
        )
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          provider = EXCLUDED.provider,
          provider_message_id = EXCLUDED.provider_message_id,
          provider_status_code = EXCLUDED.provider_status_code,
          sendgrid_message_id = EXCLUDED.sendgrid_message_id,
          sendgrid_status_code = EXCLUDED.sendgrid_status_code,
          error = EXCLUDED.error,
          recipients = EXCLUDED.recipients,
          filtered_recipients = EXCLUDED.filtered_recipients,
          subject = EXCLUDED.subject,
          template_id = EXCLUDED.template_id,
          from_email = EXCLUDED.from_email,
          request = EXCLUDED.request,
          provider_attempts = EXCLUDED.provider_attempts,
          created_at = EXCLUDED.created_at,
          updated_at = EXCLUDED.updated_at
      `,
      [
        trace.id,
        trace.status,
        trace.provider ?? null,
        trace.providerMessageId ?? null,
        trace.providerStatusCode ?? null,
        trace.sendgridMessageId ?? null,
        trace.sendgridStatusCode ?? null,
        trace.error ?? null,
        JSON.stringify(trace.recipients),
        JSON.stringify(trace.filteredRecipients ?? []),
        trace.subject ?? null,
        trace.templateId ?? null,
        trace.from,
        JSON.stringify(trace.request),
        JSON.stringify(trace.providerAttempts ?? []),
        trace.createdAt,
        trace.updatedAt,
      ],
    );
  }

  async updateTrace(id: string, updates: Partial<EmailTrace>): Promise<void> {
    const existing = await this.getTrace(id);
    if (!existing) return;

    await this.logTrace({
      ...existing,
      ...updates,
      id,
      updatedAt: new Date().toISOString(),
      events: existing.events,
    });
  }

  async getTrace(id: string): Promise<EmailTrace | undefined> {
    const result = await this.pool.query<TraceRow>('SELECT * FROM email_traces WHERE id = $1', [id]);
    const row = result.rows[0];
    if (!row) return undefined;

    const events = await this.getEventsForSend(id);
    return rowToTrace(row, events);
  }

  async listTraces(page: number, pageSize: number): Promise<PaginatedResult<EmailTrace>> {
    return this.searchTraces({ page, pageSize });
  }

  async searchTraces(query: TraceSearchQuery): Promise<PaginatedResult<EmailTrace>> {
    const values: unknown[] = [];
    const where: string[] = [];
    const addValue = (value: unknown) => {
      values.push(value);
      return `$${values.length}`;
    };

    if (query.status) {
      where.push(`status = ${addValue(query.status)}`);
    }

    if (query.provider) {
      where.push(`provider = ${addValue(query.provider)}`);
    }

    if (query.email?.trim()) {
      const param = addValue(`%${query.email.trim().toLowerCase()}%`);
      where.push(`
        EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(recipients || filtered_recipients) AS address(value)
          WHERE lower(address.value) LIKE ${param}
        )
      `);
    }

    if (query.from?.trim()) {
      where.push(`lower(from_email) LIKE ${addValue(`%${query.from.trim().toLowerCase()}%`)}`);
    }

    if (query.templateId?.trim()) {
      where.push(`lower(coalesce(template_id, '')) LIKE ${addValue(`%${query.templateId.trim().toLowerCase()}%`)}`);
    }

    const dateFrom = parseDate(query.dateFrom);
    if (dateFrom) {
      where.push(`created_at >= ${addValue(dateFrom.toISOString())}`);
    }

    const dateTo = parseDate(query.dateTo);
    if (dateTo) {
      where.push(`created_at <= ${addValue(dateTo.toISOString())}`);
    }

    if (query.q?.trim()) {
      const param = addValue(`%${query.q.trim().toLowerCase()}%`);
      where.push(`
        (
          lower(id) LIKE ${param}
          OR lower(coalesce(subject, '')) LIKE ${param}
          OR lower(coalesce(template_id, '')) LIKE ${param}
          OR lower(from_email) LIKE ${param}
          OR lower(coalesce(provider, '')) LIKE ${param}
          OR lower(coalesce(provider_message_id, '')) LIKE ${param}
          OR lower(coalesce(sendgrid_message_id, '')) LIKE ${param}
          OR lower(coalesce(error, '')) LIKE ${param}
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(recipients || filtered_recipients) AS address(value)
            WHERE lower(address.value) LIKE ${param}
          )
        )
      `);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countResult = await this.pool.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM email_traces ${whereSql}`,
      values,
    );
    const total = Number(countResult.rows[0]?.total ?? 0);

    const limitParam = addValue(query.pageSize);
    const offsetParam = addValue((query.page - 1) * query.pageSize);
    const rowsResult = await this.pool.query<TraceRow>(
      `
        SELECT *
        FROM email_traces
        ${whereSql}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limitParam}
        OFFSET ${offsetParam}
      `,
      values,
    );

    const events = await this.eventsByTraceId(rowsResult.rows.map(row => row.id));
    const traces = rowsResult.rows.map(row => rowToTrace(row, events.get(row.id) ?? []));
    return paginate(traces, total, query.page, query.pageSize);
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
    const insertResult = await this.pool.query(
      `
        INSERT INTO email_events (
          id, trace_id, event_type, email, provider_event_id,
          event_timestamp, received_at, payload
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
        ON CONFLICT (id) DO NOTHING
      `,
      [
        event.id,
        event.sendId ?? null,
        event.event.event,
        event.event.email,
        providerEventId(event),
        eventTimestamp(event),
        event.receivedAt,
        JSON.stringify(event.event),
      ],
    );

    if (!insertResult.rowCount || !event.sendId) return;

    const status = eventStatus(event.event.event);
    if (!status) return;

    await this.pool.query(
      'UPDATE email_traces SET status = $1, updated_at = $2 WHERE id = $3',
      [status, event.receivedAt, event.sendId],
    );
  }

  async listEvents(page: number, pageSize: number): Promise<PaginatedResult<StoredWebhookEvent>> {
    const countResult = await this.pool.query<{ total: string }>('SELECT count(*)::text AS total FROM email_events');
    const total = Number(countResult.rows[0]?.total ?? 0);
    const result = await this.pool.query<EventRow>(
      'SELECT * FROM email_events ORDER BY received_at DESC, id DESC LIMIT $1 OFFSET $2',
      [pageSize, (page - 1) * pageSize],
    );

    return paginate(result.rows.map(rowToEvent), total, page, pageSize);
  }

  async getEventsForSend(sendId: string): Promise<StoredWebhookEvent[]> {
    const result = await this.pool.query<EventRow>(
      'SELECT * FROM email_events WHERE trace_id = $1 ORDER BY received_at ASC, id ASC',
      [sendId],
    );
    return result.rows.map(rowToEvent);
  }

  async getPreference(email: string): Promise<NotificationPreference | undefined> {
    const result = await this.pool.query<PreferenceRow>(
      'SELECT * FROM notification_preferences WHERE email = $1',
      [email.toLowerCase()],
    );
    const row = result.rows[0];
    return row ? rowToPreference(row) : undefined;
  }

  async setPreference(pref: NotificationPreference): Promise<void> {
    await this.pool.query(
      `
        INSERT INTO notification_preferences (email, opted_out, categories, updated_at)
        VALUES ($1, $2, $3::jsonb, $4)
        ON CONFLICT (email) DO UPDATE SET
          opted_out = EXCLUDED.opted_out,
          categories = EXCLUDED.categories,
          updated_at = EXCLUDED.updated_at
      `,
      [
        pref.email.toLowerCase(),
        pref.optedOut,
        pref.categories ? JSON.stringify(pref.categories) : null,
        pref.updatedAt,
      ],
    );
  }

  async listPreferences(page: number, pageSize: number): Promise<PaginatedResult<NotificationPreference>> {
    const countResult = await this.pool.query<{ total: string }>(
      'SELECT count(*)::text AS total FROM notification_preferences',
    );
    const total = Number(countResult.rows[0]?.total ?? 0);
    const result = await this.pool.query<PreferenceRow>(
      'SELECT * FROM notification_preferences ORDER BY updated_at DESC, email ASC LIMIT $1 OFFSET $2',
      [pageSize, (page - 1) * pageSize],
    );

    return paginate(result.rows.map(rowToPreference), total, page, pageSize);
  }

  async getStats(): Promise<StatsSnapshot> {
    const traceResult = await this.pool.query<{
      total_sent: string;
      total_delivered: string;
      total_bounced: string;
      total_dropped: string;
      total_filtered: string;
      total_failed: string;
      total_dry_run: string;
      last24h_sent: string;
      last24h_delivered: string;
      last24h_bounced: string;
      last24h_failed: string;
    }>(`
      SELECT
        count(*)::text AS total_sent,
        count(*) FILTER (WHERE status = 'delivered')::text AS total_delivered,
        count(*) FILTER (WHERE status = 'bounced')::text AS total_bounced,
        count(*) FILTER (WHERE status = 'dropped')::text AS total_dropped,
        count(*) FILTER (WHERE status = 'filtered')::text AS total_filtered,
        count(*) FILTER (WHERE status = 'failed')::text AS total_failed,
        count(*) FILTER (WHERE status = 'dry_run')::text AS total_dry_run,
        count(*) FILTER (WHERE created_at >= now() - interval '24 hours')::text AS last24h_sent,
        count(*) FILTER (WHERE status = 'delivered' AND created_at >= now() - interval '24 hours')::text AS last24h_delivered,
        count(*) FILTER (WHERE status = 'bounced' AND created_at >= now() - interval '24 hours')::text AS last24h_bounced,
        count(*) FILTER (WHERE status = 'failed' AND created_at >= now() - interval '24 hours')::text AS last24h_failed
      FROM email_traces
    `);
    const eventResult = await this.pool.query<{ total_opened: string; total_clicked: string }>(`
      SELECT
        count(*) FILTER (WHERE event_type = 'open')::text AS total_opened,
        count(*) FILTER (WHERE event_type = 'click')::text AS total_clicked
      FROM email_events
    `);
    const traceStats = traceResult.rows[0];
    const eventStats = eventResult.rows[0];

    return {
      totalSent: Number(traceStats?.total_sent ?? 0),
      totalDelivered: Number(traceStats?.total_delivered ?? 0),
      totalBounced: Number(traceStats?.total_bounced ?? 0),
      totalDropped: Number(traceStats?.total_dropped ?? 0),
      totalFiltered: Number(traceStats?.total_filtered ?? 0),
      totalOpened: Number(eventStats?.total_opened ?? 0),
      totalClicked: Number(eventStats?.total_clicked ?? 0),
      totalFailed: Number(traceStats?.total_failed ?? 0),
      totalDryRun: Number(traceStats?.total_dry_run ?? 0),
      last24h: {
        sent: Number(traceStats?.last24h_sent ?? 0),
        delivered: Number(traceStats?.last24h_delivered ?? 0),
        bounced: Number(traceStats?.last24h_bounced ?? 0),
        failed: Number(traceStats?.last24h_failed ?? 0),
      },
    };
  }

  private async eventsByTraceId(traceIds: string[]): Promise<Map<string, StoredWebhookEvent[]>> {
    if (traceIds.length === 0) return new Map();

    const result = await this.pool.query<EventRow>(
      'SELECT * FROM email_events WHERE trace_id = ANY($1::text[]) ORDER BY received_at ASC, id ASC',
      [traceIds],
    );
    const grouped = new Map<string, StoredWebhookEvent[]>();

    for (const row of result.rows) {
      if (!row.trace_id) continue;
      const events = grouped.get(row.trace_id) ?? [];
      events.push(rowToEvent(row));
      grouped.set(row.trace_id, events);
    }

    return grouped;
  }
}
