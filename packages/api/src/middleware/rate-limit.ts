import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';

interface RateLimitOptions {
  keyPrefix: string;
  max: number;
  windowMs: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

function getBearerToken(request: FastifyRequest): string | undefined {
  const authHeader = request.headers.authorization;
  if (!authHeader) return undefined;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  return token || undefined;
}

export function createRateLimit(options: RateLimitOptions) {
  const entries = new Map<string, RateLimitEntry>();

  return async function rateLimit(request: FastifyRequest, reply: FastifyReply) {
    if (!config.rateLimitEnabled) return;

    const now = Date.now();
    const token = getBearerToken(request);
    const identity = token ? `token:${token}` : `ip:${request.ip}`;
    const key = `${options.keyPrefix}:${identity}`;
    const current = entries.get(key);

    if (!current || current.resetAt <= now) {
      entries.set(key, { count: 1, resetAt: now + options.windowMs });
      return;
    }

    current.count += 1;

    if (current.count <= options.max) return;

    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    reply
      .header('Retry-After', String(retryAfterSeconds))
      .header('X-RateLimit-Limit', String(options.max))
      .header('X-RateLimit-Remaining', '0')
      .header('X-RateLimit-Reset', String(Math.ceil(current.resetAt / 1000)));

    return reply.status(429).send({
      errors: [{ message: 'Rate limit exceeded' }],
    });
  };
}
