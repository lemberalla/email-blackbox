import type { SendGridMailSendRequest } from '@notification-service/shared';

/**
 * Template override service — allows mapping template IDs to different ones.
 * Useful for staging/testing where you want to redirect to test templates.
 * Currently a no-op placeholder; configure overrides via env or future config endpoint.
 */
export class TemplateOverrideService {
  private overrides: Map<string, string> = new Map();

  constructor(overrideMap?: Record<string, string>) {
    if (overrideMap) {
      for (const [from, to] of Object.entries(overrideMap)) {
        this.overrides.set(from, to);
      }
    }
  }

  apply(request: SendGridMailSendRequest): SendGridMailSendRequest {
    if (!request.template_id) return request;

    const override = this.overrides.get(request.template_id);
    if (!override) return request;

    return { ...request, template_id: override };
  }
}
