import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { SendGridMailSendRequest, EmailTrace, INotificationStore } from '@notification-service/shared';
import { CUSTOM_ARG_SEND_ID } from '@notification-service/shared';
import { validateApiKey } from '../middleware/auth.js';
import { SendGridForwarder } from '../services/sendgrid-forwarder.js';
import { PreferenceChecker } from '../services/preference-checker.js';
import { TemplateOverrideService } from '../services/template-override.js';
import { ProviderManager } from '../services/provider-manager.js';
import { generateSendId } from '../utils/id-generator.js';
import { config } from '../config.js';
import { createRateLimit } from '../middleware/rate-limit.js';

const emailSchema = z.object({
  email: z.string().email(),
  name: z.string().optional(),
});

const mailSendSchema = z.object({
  personalizations: z.array(z.object({
    to: z.array(emailSchema).min(1),
    cc: z.array(emailSchema).optional(),
    bcc: z.array(emailSchema).optional(),
    subject: z.string().optional(),
    headers: z.record(z.string()).optional(),
    substitutions: z.record(z.string()).optional(),
    dynamic_template_data: z.record(z.unknown()).optional(),
    custom_args: z.record(z.string()).optional(),
    send_at: z.number().optional(),
  })).min(1),
  from: emailSchema,
  reply_to: emailSchema.optional(),
  reply_to_list: z.array(emailSchema).optional(),
  subject: z.string().optional(),
  content: z.array(z.object({
    type: z.string(),
    value: z.string(),
  })).optional(),
  attachments: z.array(z.object({
    content: z.string(),
    type: z.string().optional(),
    filename: z.string(),
    disposition: z.enum(['attachment', 'inline']).optional(),
    content_id: z.string().optional(),
  })).optional(),
  template_id: z.string().optional(),
  headers: z.record(z.string()).optional(),
  categories: z.array(z.string()).optional(),
  custom_args: z.record(z.string()).optional(),
  send_at: z.number().optional(),
  batch_id: z.string().optional(),
  asm: z.object({
    group_id: z.number(),
    groups_to_display: z.array(z.number()).optional(),
  }).optional(),
  ip_pool_name: z.string().optional(),
  mail_settings: z.any().optional(),
  tracking_settings: z.any().optional(),
});

interface MailSendDeps {
  store: INotificationStore;
  forwarder: SendGridForwarder;
  preferenceChecker: PreferenceChecker;
  templateOverride: TemplateOverrideService;
  providerManager: ProviderManager;
}

export async function mailSendRoutes(fastify: FastifyInstance, deps: MailSendDeps) {
  const { store, preferenceChecker, templateOverride, providerManager } = deps;
  const sendRateLimit = createRateLimit({
    keyPrefix: 'mail-send',
    max: config.rateLimitSendMax,
    windowMs: config.rateLimitWindowMs,
  });

  fastify.post('/v3/mail/send', { preHandler: [sendRateLimit, validateApiKey] }, async (request, reply) => {
    // Parse and validate
    const parseResult = mailSendSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        errors: parseResult.error.errors.map(e => ({
          message: e.message,
          field: e.path.join('.'),
        })),
      });
    }

    let payload: SendGridMailSendRequest = parseResult.data as SendGridMailSendRequest;
    const sendId = generateSendId();
    const now = new Date().toISOString();

    // Collect all recipients for logging
    const allRecipients = payload.personalizations.flatMap(p => p.to.map(t => t.email));

    // Template override
    payload = templateOverride.apply(payload);

    // Preference check
    let filteredRecipients: string[] = [];
    if (config.enablePreferenceCheck) {
      const result = await preferenceChecker.check(payload);
      filteredRecipients = result.filteredRecipients;

      if (result.allFiltered) {
        // All recipients opted out — log and return 202 (no error, just skip)
        const trace: EmailTrace = {
          id: sendId,
          request: payload,
          status: 'filtered',
          recipients: allRecipients,
          filteredRecipients,
          subject: payload.subject || payload.personalizations[0]?.subject,
          templateId: payload.template_id,
          from: payload.from.email,
          createdAt: now,
          updatedAt: now,
          events: [],
        };
        await store.logTrace(trace);
        return reply.status(202).send();
      }

      payload = result.modifiedRequest;
    }

    // Inject _ns_send_id into custom_args for webhook correlation
    payload = {
      ...payload,
      personalizations: payload.personalizations.map(p => ({
        ...p,
        custom_args: { ...p.custom_args, [CUSTOM_ARG_SEND_ID]: sendId },
      })),
    };

    // Create log entry
    const trace: EmailTrace = {
      id: sendId,
      request: payload,
      status: config.dryRun ? 'dry_run' : 'pending',
      recipients: allRecipients,
      filteredRecipients: filteredRecipients.length > 0 ? filteredRecipients : undefined,
      subject: payload.subject || payload.personalizations[0]?.subject,
      templateId: payload.template_id,
      from: payload.from.email,
      createdAt: now,
      updatedAt: now,
      events: [],
    };

    if (config.dryRun) {
      await store.logTrace(trace);
      request.log.info({ sendId, recipients: allRecipients }, 'DRY_RUN: skipping provider forward');
      return reply.status(202).send();
    }

    // Forward via ProviderManager (failover across providers)
    const result = await providerManager.send(payload);

    trace.providerAttempts = result.attempts;

    if (result.success) {
      trace.status = 'forwarded';
      trace.provider = result.provider;
      trace.providerMessageId = result.messageId;
      trace.providerStatusCode = result.statusCode;
      // Backwards compat
      if (result.provider === 'sendgrid') {
        trace.sendgridMessageId = result.messageId;
        trace.sendgridStatusCode = result.statusCode;
      }

      await store.logTrace(trace);

      const replyInstance = reply.status(result.statusCode ?? 202);
      if (result.messageId) {
        replyInstance.header('x-message-id', result.messageId);
      }
      return replyInstance.send();
    }

    // All providers failed
    trace.status = 'failed';
    trace.error = result.error;
    trace.providerStatusCode = result.statusCode;
    if (result.provider) {
      trace.provider = result.provider;
    }
    await store.logTrace(trace);

    request.log.error({ sendId, error: result.error, attempts: result.attempts }, 'All providers failed');
    return reply.status(502).send({
      errors: [{ message: result.error || 'All providers failed' }],
    });
  });
}
