import type pg from 'pg';

interface PostgresMigration {
  version: number;
  name: string;
  sql: string;
}

const POSTGRES_MIGRATION_LOCK_ID = 91740623;

export const postgresMigrations: PostgresMigration[] = [
  {
    version: 1,
    name: 'create trace storage',
    sql: `
      CREATE TABLE IF NOT EXISTS email_traces (
        id text PRIMARY KEY,
        status text NOT NULL,
        provider text,
        provider_message_id text,
        provider_status_code integer,
        sendgrid_message_id text,
        sendgrid_status_code integer,
        error text,
        recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
        filtered_recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
        subject text,
        template_id text,
        from_email text NOT NULL,
        request jsonb NOT NULL,
        provider_attempts jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_at timestamptz NOT NULL,
        updated_at timestamptz NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_events (
        id text PRIMARY KEY,
        trace_id text,
        event_type text NOT NULL,
        email text NOT NULL,
        provider_event_id text,
        event_timestamp timestamptz,
        received_at timestamptz NOT NULL,
        payload jsonb NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_preferences (
        email text PRIMARY KEY,
        opted_out boolean NOT NULL,
        categories jsonb,
        updated_at timestamptz NOT NULL
      );

      CREATE INDEX IF NOT EXISTS email_traces_created_at_idx ON email_traces (created_at DESC);
      CREATE INDEX IF NOT EXISTS email_traces_status_idx ON email_traces (status);
      CREATE INDEX IF NOT EXISTS email_traces_provider_idx ON email_traces (provider);
      CREATE INDEX IF NOT EXISTS email_traces_template_id_idx ON email_traces (template_id);
      CREATE INDEX IF NOT EXISTS email_traces_recipients_gin_idx ON email_traces USING gin (recipients);
      CREATE INDEX IF NOT EXISTS email_traces_filtered_recipients_gin_idx ON email_traces USING gin (filtered_recipients);
      CREATE INDEX IF NOT EXISTS email_events_trace_id_idx ON email_events (trace_id);
      CREATE INDEX IF NOT EXISTS email_events_email_idx ON email_events (email);
      CREATE INDEX IF NOT EXISTS email_events_received_at_idx ON email_events (received_at DESC);
    `,
  },
];

export async function runPostgresMigrations(pool: pg.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version integer PRIMARY KEY,
      name text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const client = await pool.connect();

  try {
    await client.query('SELECT pg_advisory_lock($1)', [POSTGRES_MIGRATION_LOCK_ID]);
    const appliedResult = await client.query<{ version: number }>('SELECT version FROM schema_migrations');
    const appliedVersions = new Set(appliedResult.rows.map(row => row.version));

    for (const migration of postgresMigrations) {
      if (appliedVersions.has(migration.version)) continue;

      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
          [migration.version, migration.name],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [POSTGRES_MIGRATION_LOCK_ID]);
    client.release();
  }
}
