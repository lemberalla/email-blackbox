import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';

const SIGNATURE_HEADER = 'x-twilio-email-event-webhook-signature';
const TIMESTAMP_HEADER = 'x-twilio-email-event-webhook-timestamp';

export interface RawBodyRequest extends FastifyRequest {
  rawBody?: Buffer;
}

export function parseJsonWithRawBody(request: FastifyRequest, body: Buffer, done: (err: Error | null, value?: unknown) => void) {
  (request as RawBodyRequest).rawBody = body;

  try {
    done(null, JSON.parse(body.toString('utf8')));
  } catch (err) {
    done(err instanceof Error ? err : new Error(String(err)));
  }
}

export async function verifySendGridWebhookSignature(request: FastifyRequest, reply: FastifyReply) {
  const publicKey = config.sendgridWebhookPublicKey.trim();
  const shouldVerify = publicKey.length > 0 || config.sendgridWebhookRequireSignature;

  if (!shouldVerify) {
    return;
  }

  if (!publicKey) {
    return reply.status(503).send({
      errors: [{ message: 'SendGrid webhook signature verification is required but no public key is configured' }],
    });
  }

  const signature = headerValue(request.headers[SIGNATURE_HEADER]);
  const timestamp = headerValue(request.headers[TIMESTAMP_HEADER]);

  if (!signature || !timestamp) {
    return reply.status(401).send({
      errors: [{ message: 'Missing SendGrid webhook signature headers' }],
    });
  }

  if (!isFreshTimestamp(timestamp, config.sendgridWebhookMaxAgeSeconds)) {
    return reply.status(401).send({
      errors: [{ message: 'Stale SendGrid webhook timestamp' }],
    });
  }

  const rawBody = (request as RawBodyRequest).rawBody;
  if (!rawBody) {
    return reply.status(400).send({
      errors: [{ message: 'Raw webhook body is required for signature verification' }],
    });
  }

  let isValid = false;
  try {
    isValid = verifySignature({
      publicKey,
      signature,
      timestamp,
      rawBody,
    });
  } catch (err) {
    request.log.warn({ err }, 'SendGrid webhook signature verification failed');
    return reply.status(503).send({
      errors: [{ message: 'SendGrid webhook signature verifier is misconfigured' }],
    });
  }

  if (!isValid) {
    return reply.status(401).send({
      errors: [{ message: 'Invalid SendGrid webhook signature' }],
    });
  }
}

export function verifySignature(input: {
  publicKey: string;
  signature: string;
  timestamp: string;
  rawBody: Buffer;
}): boolean {
  const key = createPublicKey(input.publicKey);
  const signature = Buffer.from(input.signature, 'base64');
  const verifier = crypto.createVerify('sha256');
  verifier.update(input.timestamp);
  verifier.update(input.rawBody);
  verifier.end();

  try {
    return verifier.verify(key, signature);
  } catch {
    return false;
  }
}

function createPublicKey(publicKey: string): crypto.KeyObject {
  const normalized = publicKey.trim().replace(/\\n/g, '\n');
  if (normalized.includes('BEGIN ') && normalized.includes(' PUBLIC KEY')) {
    return crypto.createPublicKey(normalized);
  }

  return crypto.createPublicKey({
    key: Buffer.from(normalized.replace(/\s+/g, ''), 'base64'),
    format: 'der',
    type: 'spki',
  });
}

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function isFreshTimestamp(timestamp: string, maxAgeSeconds: number): boolean {
  const parsed = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(parsed)) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  return Math.abs(nowSeconds - parsed) <= maxAgeSeconds;
}
