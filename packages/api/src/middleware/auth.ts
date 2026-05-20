import type { FastifyRequest, FastifyReply } from 'fastify';
import { config } from '../config.js';

export async function validateApiKey(request: FastifyRequest, reply: FastifyReply) {
  const authHeader = request.headers.authorization;
  if (!authHeader) {
    return reply.status(401).send({ errors: [{ message: 'Missing Authorization header' }] });
  }

  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!config.apiKeys.includes(token)) {
    return reply.status(403).send({ errors: [{ message: 'Invalid API key' }] });
  }
}

export async function validateAdminKey(request: FastifyRequest, reply: FastifyReply) {
  if (!config.adminApiKey) {
    return reply.status(503).send({ errors: [{ message: 'Admin API key is not configured' }] });
  }

  const authHeader = request.headers.authorization;
  if (!authHeader) {
    return reply.status(401).send({ errors: [{ message: 'Missing Authorization header' }] });
  }

  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (token !== config.adminApiKey) {
    return reply.status(403).send({ errors: [{ message: 'Invalid admin API key' }] });
  }
}
