import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SendGridMailSendRequest } from '@notification-service/shared';

// Mock fetch globally
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.stubEnv('POSTMARK_SERVER_TOKEN', 'pm-test-token');

import { PostmarkProvider } from '../providers/postmark-provider.js';

describe('PostmarkProvider', () => {
  let provider: PostmarkProvider;

  beforeEach(() => {
    mockFetch.mockReset();
    provider = new PostmarkProvider();
  });

  const basePayload: SendGridMailSendRequest = {
    personalizations: [{
      to: [
        { email: 'user@example.com', name: 'User' },
        { email: 'user2@example.com' },
      ],
      cc: [{ email: 'cc@example.com' }],
      bcc: [{ email: 'bcc@example.com', name: 'BCC' }],
      subject: 'Test Subject',
    }],
    from: { email: 'sender@test.com', name: 'Sender' },
    reply_to: { email: 'reply@test.com', name: 'Reply To' },
    content: [
      { type: 'text/plain', value: 'Hello plain' },
      { type: 'text/html', value: '<b>Hello html</b>' },
    ],
  };

  it('should translate SendGrid payload to Postmark format', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ MessageID: 'pm-msg-123' }),
    });

    const result = await provider.send(basePayload);

    expect(result.statusCode).toBe(200);
    expect(result.messageId).toBe('pm-msg-123');
    expect(result.provider).toBe('postmark');

    // Verify the fetch call
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.postmarkapp.com/email');
    expect(options.headers['X-Postmark-Server-Token']).toBe('pm-test-token');

    const body = JSON.parse(options.body);
    expect(body.From).toBe('Sender <sender@test.com>');
    expect(body.To).toBe('User <user@example.com>, user2@example.com');
    expect(body.Cc).toBe('cc@example.com');
    expect(body.Bcc).toBe('BCC <bcc@example.com>');
    expect(body.Subject).toBe('Test Subject');
    expect(body.HtmlBody).toBe('<b>Hello html</b>');
    expect(body.TextBody).toBe('Hello plain');
    expect(body.ReplyTo).toBe('Reply To <reply@test.com>');
    expect(body.MessageStream).toBe('outbound');
  });

  it('should return 422 for template-only sends', async () => {
    const templatePayload: SendGridMailSendRequest = {
      personalizations: [{ to: [{ email: 'user@example.com' }] }],
      from: { email: 'sender@test.com' },
      template_id: 'd-abc123',
    };

    const result = await provider.send(templatePayload);

    expect(result.statusCode).toBe(422);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should map attachments', async () => {
    const payloadWithAttachments: SendGridMailSendRequest = {
      ...basePayload,
      attachments: [
        { content: 'base64data', filename: 'doc.pdf', type: 'application/pdf' },
        { content: 'imgdata', filename: 'logo.png', type: 'image/png', content_id: 'logo' },
      ],
    };

    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ MessageID: 'pm-attach' }),
    });

    await provider.send(payloadWithAttachments);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.Attachments).toHaveLength(2);
    expect(body.Attachments[0].Name).toBe('doc.pdf');
    expect(body.Attachments[0].ContentType).toBe('application/pdf');
    expect(body.Attachments[1].ContentID).toBe('logo');
  });

  it('should handle Postmark error responses', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ ErrorCode: 300, Message: 'Invalid email' }),
    });

    const result = await provider.send(basePayload);

    expect(result.statusCode).toBe(422);
    expect(result.messageId).toBeUndefined();
  });

  it('should handle network errors by throwing', async () => {
    mockFetch.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(provider.send(basePayload)).rejects.toThrow('ECONNREFUSED');
  });
});
