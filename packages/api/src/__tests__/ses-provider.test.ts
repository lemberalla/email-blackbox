import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SendGridMailSendRequest } from '@notification-service/shared';

// Mock the AWS SDK before importing SESProvider
const mockSend = vi.fn();
vi.mock('@aws-sdk/client-sesv2', () => ({
  SESv2Client: vi.fn(function SESv2ClientMock() {
    return {
    send: mockSend,
    };
  }),
  SendEmailCommand: vi.fn(function SendEmailCommandMock(input: unknown) {
    return { input };
  }),
}));

vi.stubEnv('AWS_SES_REGION', 'us-east-1');

import { SESProvider } from '../providers/ses-provider.js';

describe('SESProvider', () => {
  let provider: SESProvider;

  beforeEach(() => {
    mockSend.mockReset();
    provider = new SESProvider();
  });

  const basePayload: SendGridMailSendRequest = {
    personalizations: [{
      to: [{ email: 'user@example.com', name: 'User' }],
      cc: [{ email: 'cc@example.com' }],
      bcc: [{ email: 'bcc@example.com' }],
      subject: 'Personalized Subject',
    }],
    from: { email: 'sender@test.com', name: 'Sender' },
    reply_to: { email: 'reply@test.com' },
    content: [
      { type: 'text/plain', value: 'Hello plain' },
      { type: 'text/html', value: '<b>Hello html</b>' },
    ],
  };

  it('should translate SendGrid payload to SES format', async () => {
    mockSend.mockResolvedValue({
      MessageId: 'ses-msg-123',
      $metadata: { httpStatusCode: 200 },
    });

    const result = await provider.send(basePayload);

    expect(result.statusCode).toBe(200);
    expect(result.messageId).toBe('ses-msg-123');
    expect(result.provider).toBe('ses');

    // Verify the command was constructed correctly
    const { SendEmailCommand } = await import('@aws-sdk/client-sesv2');
    expect(SendEmailCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        FromEmailAddress: 'Sender <sender@test.com>',
        ReplyToAddresses: ['reply@test.com'],
        Destination: {
          ToAddresses: ['User <user@example.com>'],
          CcAddresses: ['cc@example.com'],
          BccAddresses: ['bcc@example.com'],
        },
      }),
    );
  });

  it('should return 422 for template-only sends', async () => {
    const templatePayload: SendGridMailSendRequest = {
      personalizations: [{ to: [{ email: 'user@example.com' }] }],
      from: { email: 'sender@test.com' },
      template_id: 'd-abc123',
    };

    const result = await provider.send(templatePayload);

    expect(result.statusCode).toBe(422);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('should handle SES errors by throwing', async () => {
    mockSend.mockRejectedValue(new Error('SES rate limit'));

    await expect(provider.send(basePayload)).rejects.toThrow('SES rate limit');
  });

  it('should use top-level subject when personalization has no subject', async () => {
    const noSubjPayload: SendGridMailSendRequest = {
      personalizations: [{ to: [{ email: 'user@example.com' }] }],
      from: { email: 'sender@test.com' },
      subject: 'Top Level Subject',
      content: [{ type: 'text/plain', value: 'body' }],
    };

    mockSend.mockResolvedValue({
      MessageId: 'ses-msg-456',
      $metadata: { httpStatusCode: 200 },
    });

    await provider.send(noSubjPayload);

    const { SendEmailCommand } = await import('@aws-sdk/client-sesv2');
    const lastCall = (SendEmailCommand as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    expect(lastCall.Content.Simple.Subject.Data).toBe('Top Level Subject');
  });
});
