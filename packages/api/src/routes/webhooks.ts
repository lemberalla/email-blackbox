import type { FastifyInstance } from 'fastify';
import type { SendGridWebhookEvent } from '@email-blackbox/shared';
import { WebhookProcessor } from '../services/webhook-processor.js';
import { config } from '../config.js';
import { createRateLimit } from '../middleware/rate-limit.js';
import { parseJsonWithRawBody, verifySendGridWebhookSignature } from '../middleware/sendgrid-webhook-signature.js';

interface WebhookDeps {
  webhookProcessor: WebhookProcessor;
}

export async function webhookRoutes(fastify: FastifyInstance, deps: WebhookDeps) {
  const { webhookProcessor } = deps;
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'buffer' }, parseJsonWithRawBody);

  const webhookRateLimit = createRateLimit({
    keyPrefix: 'sendgrid-webhook',
    max: config.rateLimitWebhookMax,
    windowMs: config.rateLimitWindowMs,
  });

  fastify.post('/webhooks/sendgrid', { preHandler: [webhookRateLimit, verifySendGridWebhookSignature] }, async (request, reply) => {
    const events = request.body as SendGridWebhookEvent[];

    if (!Array.isArray(events)) {
      return reply.status(400).send({ errors: [{ message: 'Expected array of events' }] });
    }

    await webhookProcessor.processEvents(events);
    return reply.status(200).send();
  });
}
