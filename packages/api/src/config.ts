import 'dotenv/config';
import { DEFAULT_PORT, DEFAULT_MEMORY_STORE_MAX, DEFAULT_LOG_DIR } from '@email-blackbox/shared';
import type { ProviderName } from '@email-blackbox/shared';

export type StorageDriver = 'jsonl' | 'postgres';

export interface Config {
  port: number;
  sendgridApiKey: string;
  apiKeys: string[];
  adminApiKey: string;
  logDir: string;
  memoryStoreMax: number;
  storageDriver: StorageDriver;
  databaseUrl: string;
  dryRun: boolean;
  enablePreferenceCheck: boolean;
  // Multi-provider
  providerOrder: ProviderName[];
  providerMaxFailures: number;
  providerCooldownMs: number;
  awsAccessKeyId: string;
  awsSecretAccessKey: string;
  awsSesRegion: string;
  postmarkServerToken: string;
  rateLimitEnabled: boolean;
  rateLimitWindowMs: number;
  rateLimitSendMax: number;
  rateLimitAdminMax: number;
  rateLimitWebhookMax: number;
  sendgridWebhookPublicKey: string;
  sendgridWebhookRequireSignature: boolean;
  sendgridWebhookMaxAgeSeconds: number;
}

function loadConfig(): Config {
  const providerOrderRaw = process.env.PROVIDER_ORDER || 'sendgrid';
  const providerOrder = providerOrderRaw
    .split(',')
    .map(p => p.trim())
    .filter(Boolean) as ProviderName[];

  return {
    port: parseInt(process.env.PORT || String(DEFAULT_PORT), 10),
    sendgridApiKey: process.env.SENDGRID_API_KEY || '',
    apiKeys: (process.env.API_KEYS || '').split(',').map(k => k.trim()).filter(Boolean),
    adminApiKey: process.env.ADMIN_API_KEY || '',
    logDir: process.env.LOG_DIR || DEFAULT_LOG_DIR,
    memoryStoreMax: parseInt(process.env.MEMORY_STORE_MAX_ENTRIES || String(DEFAULT_MEMORY_STORE_MAX), 10),
    storageDriver: parseStorageDriver(process.env.STORAGE_DRIVER),
    databaseUrl: process.env.DATABASE_URL || '',
    dryRun: process.env.DRY_RUN === 'true',
    enablePreferenceCheck: process.env.ENABLE_PREFERENCE_CHECK === 'true',
    providerOrder,
    providerMaxFailures: parseInt(process.env.PROVIDER_MAX_FAILURES || '3', 10),
    providerCooldownMs: parseInt(process.env.PROVIDER_COOLDOWN_MS || '60000', 10),
    awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    awsSesRegion: process.env.AWS_SES_REGION || 'ap-southeast-2',
    postmarkServerToken: process.env.POSTMARK_SERVER_TOKEN || '',
    rateLimitEnabled: process.env.RATE_LIMIT_ENABLED !== 'false',
    rateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    rateLimitSendMax: parsePositiveInt(process.env.RATE_LIMIT_SEND_MAX, 120),
    rateLimitAdminMax: parsePositiveInt(process.env.RATE_LIMIT_ADMIN_MAX, 300),
    rateLimitWebhookMax: parsePositiveInt(process.env.RATE_LIMIT_WEBHOOK_MAX, 600),
    sendgridWebhookPublicKey: process.env.SENDGRID_WEBHOOK_PUBLIC_KEY || '',
    sendgridWebhookRequireSignature: process.env.SENDGRID_WEBHOOK_REQUIRE_SIGNATURE === 'true',
    sendgridWebhookMaxAgeSeconds: parsePositiveInt(process.env.SENDGRID_WEBHOOK_MAX_AGE_SECONDS, 600),
  };
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseStorageDriver(value: string | undefined): StorageDriver {
  if (!value || value === 'jsonl') return 'jsonl';
  if (value === 'postgres') return 'postgres';
  throw new Error(`Invalid STORAGE_DRIVER "${value}". Expected "jsonl" or "postgres".`);
}

// Use a proxy so config values are always read fresh from env
export const config: Config = new Proxy({} as Config, {
  get(_target, prop: string) {
    return loadConfig()[prop as keyof Config];
  },
});
