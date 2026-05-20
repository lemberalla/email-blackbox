import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import type { SendGridMailSendRequest, IEmailProvider, ProviderSendResponse } from '@notification-service/shared';
import { config } from '../config.js';

export class SESProvider implements IEmailProvider {
  readonly name = 'ses' as const;
  private client: SESv2Client;

  constructor() {
    this.client = new SESv2Client({
      region: config.awsSesRegion,
      credentials: config.awsAccessKeyId
        ? {
            accessKeyId: config.awsAccessKeyId,
            secretAccessKey: config.awsSecretAccessKey,
          }
        : undefined, // Falls back to default credential chain
    });
  }

  async send(payload: SendGridMailSendRequest): Promise<ProviderSendResponse> {
    // Template-only sends cannot be fulfilled by SES
    if (payload.template_id && !payload.content?.length) {
      return { statusCode: 422, provider: this.name };
    }

    const personalization = payload.personalizations[0];
    const toAddresses = personalization.to.map(t => t.name ? `${t.name} <${t.email}>` : t.email);
    const ccAddresses = personalization.cc?.map(c => c.name ? `${c.name} <${c.email}>` : c.email);
    const bccAddresses = personalization.bcc?.map(b => b.name ? `${b.name} <${b.email}>` : b.email);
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

    const command = new SendEmailCommand({
      FromEmailAddress: fromAddress,
      ReplyToAddresses: replyTo ? [replyTo] : undefined,
      Destination: {
        ToAddresses: toAddresses,
        CcAddresses: ccAddresses,
        BccAddresses: bccAddresses,
      },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: {
            ...(htmlContent ? { Html: { Data: htmlContent, Charset: 'UTF-8' } } : {}),
            ...(textContent ? { Text: { Data: textContent, Charset: 'UTF-8' } } : {}),
          },
        },
      },
    });

    const result = await this.client.send(command);

    return {
      statusCode: result.$metadata.httpStatusCode ?? 200,
      messageId: result.MessageId,
      provider: this.name,
    };
  }
}
