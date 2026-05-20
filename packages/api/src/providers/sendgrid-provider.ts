import { SENDGRID_API_BASE } from '@notification-service/shared';
import type { SendGridMailSendRequest, IEmailProvider, ProviderSendResponse } from '@notification-service/shared';
import { config } from '../config.js';

export class SendGridProvider implements IEmailProvider {
  readonly name = 'sendgrid' as const;

  async send(payload: SendGridMailSendRequest): Promise<ProviderSendResponse> {
    const response = await fetch(`${SENDGRID_API_BASE}/v3/mail/send`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.sendgridApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const messageId = response.headers.get('x-message-id') || undefined;

    return {
      statusCode: response.status,
      messageId,
      provider: this.name,
    };
  }
}
