import type { SendGridMailSendRequest, IEmailProvider, ProviderSendResponse } from '@notification-service/shared';
import { config } from '../config.js';

const POSTMARK_API_BASE = 'https://api.postmarkapp.com';

export class PostmarkProvider implements IEmailProvider {
  readonly name = 'postmark' as const;

  async send(payload: SendGridMailSendRequest): Promise<ProviderSendResponse> {
    // Template-only sends cannot be fulfilled by Postmark
    if (payload.template_id && !payload.content?.length) {
      return { statusCode: 422, provider: this.name };
    }

    const personalization = payload.personalizations[0];
    const toAddresses = personalization.to
      .map(t => t.name ? `${t.name} <${t.email}>` : t.email)
      .join(', ');
    const ccAddresses = personalization.cc
      ?.map(c => c.name ? `${c.name} <${c.email}>` : c.email)
      .join(', ');
    const bccAddresses = personalization.bcc
      ?.map(b => b.name ? `${b.name} <${b.email}>` : b.email)
      .join(', ');
    const subject = personalization.subject || payload.subject || '(no subject)';
    const fromAddress = payload.from.name
      ? `${payload.from.name} <${payload.from.email}>`
      : payload.from.email;

    const htmlContent = payload.content?.find(c => c.type === 'text/html')?.value;
    const textContent = payload.content?.find(c => c.type === 'text/plain')?.value;

    const replyTo = payload.reply_to
      ? (payload.reply_to.name
          ? `${payload.reply_to.name} <${payload.reply_to.email}>`
          : payload.reply_to.email)
      : undefined;

    const postmarkPayload: Record<string, unknown> = {
      From: fromAddress,
      To: toAddresses,
      Subject: subject,
      ...(htmlContent ? { HtmlBody: htmlContent } : {}),
      ...(textContent ? { TextBody: textContent } : {}),
      ...(ccAddresses ? { Cc: ccAddresses } : {}),
      ...(bccAddresses ? { Bcc: bccAddresses } : {}),
      ...(replyTo ? { ReplyTo: replyTo } : {}),
      MessageStream: 'outbound',
    };

    // Map attachments
    if (payload.attachments?.length) {
      postmarkPayload.Attachments = payload.attachments.map(a => ({
        Name: a.filename,
        Content: a.content,
        ContentType: a.type || 'application/octet-stream',
        ...(a.content_id ? { ContentID: a.content_id } : {}),
      }));
    }

    const response = await fetch(`${POSTMARK_API_BASE}/email`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-Postmark-Server-Token': config.postmarkServerToken,
      },
      body: JSON.stringify(postmarkPayload),
    });

    let messageId: string | undefined;
    if (response.ok) {
      try {
        const body = await response.json() as { MessageID?: string };
        messageId = body.MessageID;
      } catch {
        // Response may not be JSON
      }
    }

    return {
      statusCode: response.status,
      messageId,
      provider: this.name,
    };
  }
}
