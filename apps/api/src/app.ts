import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler, hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { PHOTO_LIMITS } from '@barrow/shared';
import type { Deps } from './deps.js';
import { AppError } from './errors.js';
import { adminRoutes } from './routes/admin.js';
import { auditRoutes } from './routes/audit.js';
import { chatRoutes } from './routes/chat.js';
import { fileRoutes } from './routes/files.js';
import { issueRoutes } from './routes/issues.js';
import { meRoutes } from './routes/me.js';
import { newsRoutes } from './routes/news.js';
import { noteRoutes } from './routes/notes.js';
import { numbersRoutes } from './routes/numbers.js';
import { photoRoutes } from './routes/photos.js';
import { platformRoutes } from './routes/platform.js';
import { recordingRoutes } from './routes/recordings.js';
import { siteRoutes } from './routes/sites.js';
import { streamRoutes } from './routes/stream.js';

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({ logger: deps.config.NODE_ENV === 'test' ? false : {
      level: 'info',
      // Query strings can hold a live-update ticket or a signed file link: never log them.
      serializers: { req: (r) => ({ method: r.method, url: r.url?.split('?')[0], remoteAddress: r.socket?.remoteAddress }) },
    }, bodyLimit: 2 * 1024 * 1024 });
  app.decorate('deps', deps);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Browsers and HTTP clients often send Content-Type: application/json with no body on action endpoints (read, approve).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    if (body === '' || body === undefined) return done(null, undefined);
    try { done(null, JSON.parse(body as string)); } catch { done(Object.assign(new Error('Body is not valid JSON'), { statusCode: 400, code: 'invalid_json' }), undefined); }
  });

  const origins = deps.config.CORS_ORIGINS.split(',').map((s) => s.trim());
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || origins.includes(origin)),
    allowedHeaders: ['authorization', 'content-type', 'x-company-id', 'range', 'idempotency-key'],
    exposedHeaders: ['content-disposition'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(multipart, { limits: { fileSize: PHOTO_LIMITS.maxBytes, files: 1, fields: 5 } });
  await app.register(swagger, {
    openapi: {
      info: { title: 'Barrow API', version: '0.1.0', description: 'Notes, issues, site news and chat for construction sites.' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      security: [{ bearer: [] }],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) return reply.status(err.status).send({ error: err.code, message: err.message, details: err.details });
    if (hasZodFastifySchemaValidationErrors(err)) return reply.status(400).send({ error: 'validation_error', message: 'Request validation failed', details: err.validation });
    if (isResponseSerializationError(err)) {
      req.log.error({ err }, 'response serialization failed');
      return reply.status(500).send({ error: 'serialization_error', message: 'Response did not match schema' });
    }
    const e = err as { statusCode?: number; code?: string; message: string };
    if (e.code === 'FST_REQ_FILE_TOO_LARGE') return reply.status(413).send({ error: 'file_too_large', message: `Files are limited to ${PHOTO_LIMITS.maxBytes / 1024 / 1024} MB` });
    if (e.code === '42501') return reply.status(403).send({ error: 'forbidden', message: 'Blocked by data-layer policy' });
    if (e.code === '22021' || e.code === '22P05' || e.code === '22P02') return reply.status(400).send({ error: 'invalid_text', message: 'Text contains characters that cannot be stored (for example a NUL byte)' });
    if (e.code === '23503') return reply.status(422).send({ error: 'wrong_place', message: 'That site or area does not exist here' });
    if (e.code === '23505') return reply.status(409).send({ error: 'conflict', message: 'Resource already exists' });
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.code ?? 'bad_request', message: e.message });
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: 'internal_error', message: 'Internal server error' });
  });

  for (const r of [meRoutes, streamRoutes, siteRoutes, noteRoutes, issueRoutes, photoRoutes, fileRoutes, recordingRoutes, newsRoutes, chatRoutes, numbersRoutes, adminRoutes, auditRoutes, platformRoutes]) await app.register(r);
  return app;
}
