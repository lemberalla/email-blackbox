import type {
  SendGridMailSendRequest,
  IEmailProvider,
  ProviderName,
  ProviderSendResult,
  ProviderAttempt,
  ProviderHealth,
} from '@notification-service/shared';

interface ProviderState {
  consecutiveFailures: number;
  cooldownUntil: number; // timestamp ms, 0 = no cooldown
  lastFailure?: string;
  lastSuccess?: string;
}

const BAD_PAYLOAD_CODES = new Set([400, 422]);
const RETRYABLE_CODES = new Set([403, 429, 500, 502, 503, 504]);

export class ProviderManager {
  private providers: IEmailProvider[];
  private state: Map<ProviderName, ProviderState> = new Map();
  private maxFailures: number;
  private cooldownMs: number;

  constructor(
    providers: IEmailProvider[],
    opts: { maxFailures?: number; cooldownMs?: number } = {},
  ) {
    this.providers = providers;
    this.maxFailures = opts.maxFailures ?? 3;
    this.cooldownMs = opts.cooldownMs ?? 60_000;

    for (const p of providers) {
      this.state.set(p.name, { consecutiveFailures: 0, cooldownUntil: 0 });
    }
  }

  async send(payload: SendGridMailSendRequest): Promise<ProviderSendResult> {
    const isTemplateOnly = !!payload.template_id && !payload.content?.length;
    const attempts: ProviderAttempt[] = [];

    for (const provider of this.providers) {
      const state = this.state.get(provider.name)!;

      // Skip providers in cooldown
      if (state.cooldownUntil > Date.now()) {
        continue;
      }

      // If template-only, only SendGrid can handle it
      if (isTemplateOnly && provider.name !== 'sendgrid') {
        continue;
      }

      const start = Date.now();
      try {
        const response = await provider.send(payload);
        const durationMs = Date.now() - start;

        const attempt: ProviderAttempt = {
          provider: provider.name,
          statusCode: response.statusCode,
          messageId: response.messageId,
          durationMs,
        };
        attempts.push(attempt);

        // Bad payload — don't retry other providers
        if (BAD_PAYLOAD_CODES.has(response.statusCode)) {
          this.recordFailure(provider.name);
          return {
            success: false,
            provider: provider.name,
            statusCode: response.statusCode,
            attempts,
            error: `Bad payload (${response.statusCode})`,
          };
        }

        // Retryable error — try next provider
        if (RETRYABLE_CODES.has(response.statusCode)) {
          attempt.error = `Provider returned ${response.statusCode}`;
          this.recordFailure(provider.name);
          continue;
        }

        if (response.statusCode >= 200 && response.statusCode < 300) {
          this.recordSuccess(provider.name);
          return {
            success: true,
            provider: provider.name,
            messageId: response.messageId,
            statusCode: response.statusCode,
            attempts,
          };
        }

        attempt.error = `Provider returned ${response.statusCode}`;
        this.recordFailure(provider.name);
        continue;
      } catch (err) {
        const durationMs = Date.now() - start;
        const errorMessage = err instanceof Error ? err.message : String(err);
        attempts.push({
          provider: provider.name,
          error: errorMessage,
          durationMs,
        });
        this.recordFailure(provider.name);
        // Network error — try next provider
        continue;
      }
    }

    // Template-only sends that failed because SendGrid was down
    if (isTemplateOnly) {
      return {
        success: false,
        attempts,
        error: 'Template-only sends require SendGrid, which is currently unavailable',
      };
    }

    return {
      success: false,
      attempts,
      error: 'All providers failed',
    };
  }

  private recordFailure(name: ProviderName): void {
    const state = this.state.get(name)!;
    state.consecutiveFailures++;
    state.lastFailure = new Date().toISOString();

    if (state.consecutiveFailures >= this.maxFailures) {
      state.cooldownUntil = Date.now() + this.cooldownMs;
    }
  }

  private recordSuccess(name: ProviderName): void {
    const state = this.state.get(name)!;
    state.consecutiveFailures = 0;
    state.cooldownUntil = 0;
    state.lastSuccess = new Date().toISOString();
  }

  getHealthStatus(): ProviderHealth[] {
    return this.providers.map(p => {
      const state = this.state.get(p.name)!;
      const inCooldown = state.cooldownUntil > Date.now();
      return {
        provider: p.name,
        healthy: !inCooldown && state.consecutiveFailures < this.maxFailures,
        consecutiveFailures: state.consecutiveFailures,
        cooldownUntil: inCooldown ? new Date(state.cooldownUntil).toISOString() : undefined,
        lastFailure: state.lastFailure,
        lastSuccess: state.lastSuccess,
      };
    });
  }
}
