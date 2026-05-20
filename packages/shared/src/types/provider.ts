import type { SendGridMailSendRequest } from './sendgrid.js';

export type ProviderName = 'sendgrid' | 'ses' | 'postmark';

export interface ProviderSendResponse {
  statusCode: number;
  messageId?: string;
  provider: ProviderName;
}

export interface ProviderAttempt {
  provider: ProviderName;
  statusCode?: number;
  messageId?: string;
  error?: string;
  durationMs: number;
}

export interface ProviderSendResult {
  success: boolean;
  provider?: ProviderName;
  messageId?: string;
  statusCode?: number;
  attempts: ProviderAttempt[];
  error?: string;
}

export interface ProviderHealth {
  provider: ProviderName;
  healthy: boolean;
  consecutiveFailures: number;
  cooldownUntil?: string;
  lastFailure?: string;
  lastSuccess?: string;
}

export interface IEmailProvider {
  readonly name: ProviderName;
  send(payload: SendGridMailSendRequest): Promise<ProviderSendResponse>;
}
