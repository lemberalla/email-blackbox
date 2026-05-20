import Fastify from 'fastify';
import cors from '@fastify/cors';
import type { IEmailProvider } from '@notification-service/shared';
import { config } from './config.js';
import { createStore } from './storage/index.js';
import { SendGridForwarder } from './services/sendgrid-forwarder.js';
import { PreferenceChecker } from './services/preference-checker.js';
import { TemplateOverrideService } from './services/template-override.js';
import { WebhookProcessor } from './services/webhook-processor.js';
import { ProviderManager } from './services/provider-manager.js';
import { SendGridProvider } from './providers/sendgrid-provider.js';
import { SESProvider } from './providers/ses-provider.js';
import { PostmarkProvider } from './providers/postmark-provider.js';
import { healthRoutes } from './routes/health.js';
import { mailSendRoutes } from './routes/mail-send.js';
import { webhookRoutes } from './routes/webhooks.js';
import { adminApiRoutes } from './routes/admin-api.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestLogger } from './middleware/request-logger.js';

function createProviders(): IEmailProvider[] {
  const providerMap: Record<string, () => IEmailProvider> = {
    sendgrid: () => new SendGridProvider(),
    ses: () => new SESProvider(),
    postmark: () => new PostmarkProvider(),
  };

  return config.providerOrder
    .filter(name => name in providerMap)
    .map(name => providerMap[name]());
}

export async function buildServer() {
  const fastify = Fastify({
    logger: {
      level: 'info',
      transport: {
        target: 'pino/file',
        options: { destination: 1 }, // stdout
      },
    },
  });

  // Plugins
  await fastify.register(cors, { origin: true });

  // Global hooks
  fastify.addHook('onRequest', requestLogger);
  fastify.setErrorHandler(errorHandler);

  // Initialize dependencies
  const store = await createStore({
    storageDriver: config.storageDriver,
    memoryStoreMax: config.memoryStoreMax,
    logDir: config.logDir,
    databaseUrl: config.databaseUrl,
  });
  const forwarder = new SendGridForwarder();
  const preferenceChecker = new PreferenceChecker(store);
  const templateOverride = new TemplateOverrideService();
  const webhookProcessor = new WebhookProcessor(store);

  const providers = createProviders();
  const providerManager = new ProviderManager(providers, {
    maxFailures: config.providerMaxFailures,
    cooldownMs: config.providerCooldownMs,
  });

  // Register routes
  await fastify.register(healthRoutes);
  await fastify.register(mailSendRoutes, {
    store,
    forwarder,
    preferenceChecker,
    templateOverride,
    providerManager,
  } as any);
  await fastify.register(webhookRoutes, { webhookProcessor } as any);
  await fastify.register(adminApiRoutes, { store, providerManager } as any);

  return fastify;
}
