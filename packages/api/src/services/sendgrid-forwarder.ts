import { SENDGRID_API_BASE } from '@email-blackbox/shared';
import type { SendGridMailSendRequest, SendGridMailSendResponse } from '@email-blackbox/shared';
import { config } from '../config.js';

export class SendGridForwarder {
  async forward(payload: SendGridMailSendRequest): Promise<SendGridMailSendResponse> {
    const response = await fetch(`${SENDGRID_API_BASE}/v3/mail/send`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.sendgridApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const messageId = response.headers.get('x-message-id') || undefined;
    let headers: Record<string, string> | undefined;

    if (messageId) {
      headers = { 'x-message-id': messageId };
    }

    return {
      statusCode: response.status,
      headers,
      messageId,
    };
  }
}
