import type { FastifyInstance } from 'fastify';
import type { INotificationStore, NotificationPreference, TraceSearchQuery } from '@notification-service/shared';
import { validateAdminKey } from '../middleware/auth.js';
import { ProviderManager } from '../services/provider-manager.js';
import { config } from '../config.js';
import { createRateLimit } from '../middleware/rate-limit.js';

interface AdminDeps {
  store: INotificationStore;
  providerManager: ProviderManager;
}

interface TraceQuerystring {
  page?: string;
  pageSize?: string;
  q?: string;
  email?: string;
  status?: TraceSearchQuery['status'];
  provider?: TraceSearchQuery['provider'];
  from?: string;
  templateId?: string;
  dateFrom?: string;
  dateTo?: string;
}

function parsePageParam(value: string | undefined, fallback: number, max?: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  const bounded = Number.isFinite(parsed) ? Math.max(1, parsed) : fallback;
  return max ? Math.min(max, bounded) : bounded;
}

function parseTraceSearchQuery(query: TraceQuerystring): TraceSearchQuery {
  return {
    page: parsePageParam(query.page, 1),
    pageSize: parsePageParam(query.pageSize, 20, 100),
    q: query.q || undefined,
    email: query.email || undefined,
    status: query.status || undefined,
    provider: query.provider || undefined,
    from: query.from || undefined,
    templateId: query.templateId || undefined,
    dateFrom: query.dateFrom || undefined,
    dateTo: query.dateTo || undefined,
  };
}

export async function adminApiRoutes(fastify: FastifyInstance, deps: AdminDeps) {
  const { store, providerManager } = deps;

  // All admin routes require admin auth
  fastify.addHook('preHandler', createRateLimit({
    keyPrefix: 'admin-api',
    max: config.rateLimitAdminMax,
    windowMs: config.rateLimitWindowMs,
  }));
  fastify.addHook('preHandler', validateAdminKey);

  // Stats overview
  fastify.get('/api/stats', async () => {
    return store.getStats();
  });

  // Provider health
  fastify.get('/api/providers/health', async () => {
    return providerManager.getHealthStatus();
  });

  // Paginated email traces
  fastify.get<{ Querystring: TraceQuerystring }>(
    '/api/traces',
    async (request) => {
      return store.searchTraces(parseTraceSearchQuery(request.query));
    },
  );

  // Backwards-compatible send log route
  fastify.get<{ Querystring: TraceQuerystring }>(
    '/api/logs',
    async (request) => {
      return store.searchTraces(parseTraceSearchQuery(request.query));
    },
  );

  // Single email trace
  fastify.get<{ Params: { id: string } }>(
    '/api/traces/:id',
    async (request, reply) => {
      const trace = await store.getTrace(request.params.id);
      if (!trace) {
        return reply.status(404).send({ errors: [{ message: 'Trace not found' }] });
      }
      return trace;
    },
  );

  // Backwards-compatible send log detail route
  fastify.get<{ Params: { id: string } }>(
    '/api/logs/:id',
    async (request, reply) => {
      const trace = await store.getTrace(request.params.id);
      if (!trace) {
        return reply.status(404).send({ errors: [{ message: 'Send not found' }] });
      }
      return trace;
    },
  );

  // Paginated webhook events
  fastify.get<{ Querystring: { page?: string; pageSize?: string } }>(
    '/api/events',
    async (request) => {
      const page = parsePageParam(request.query.page, 1);
      const pageSize = parsePageParam(request.query.pageSize, 20, 100);
      return store.listEvents(page, pageSize);
    },
  );

  // Notification preferences
  fastify.get<{ Querystring: { page?: string; pageSize?: string } }>(
    '/api/preferences',
    async (request) => {
      const page = parsePageParam(request.query.page, 1);
      const pageSize = parsePageParam(request.query.pageSize, 20, 100);
      return store.listPreferences(page, pageSize);
    },
  );

  // Set preference
  fastify.put<{ Body: { email: string; optedOut: boolean; categories?: string[] } }>(
    '/api/preferences',
    async (request, reply) => {
      const { email, optedOut, categories } = request.body;
      if (!email) {
        return reply.status(400).send({ errors: [{ message: 'email is required' }] });
      }

      const pref: NotificationPreference = {
        email: email.toLowerCase(),
        optedOut,
        categories,
        updatedAt: new Date().toISOString(),
      };

      await store.setPreference(pref);
      return reply.status(200).send(pref);
    },
  );
}
