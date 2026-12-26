import { type Role } from '@barrow/shared';
import { sql } from 'kysely';
import { type ZPlugin, z } from './_zod.js';
import { withContext } from '../db.js';
import { AppError } from '../errors.js';
import { signToken, verifyToken } from '../services/sign.js';

interface Ticket extends Record<string, unknown> {
  u: string;
  t: string;
  r: Role;
}

export const streamRoutes: ZPlugin = async (app) => {
  const { authn, config, hub } = app.deps;
  const origins = config.CORS_ORIGINS.split(',').map((s) => s.trim());

  app.post('/v1/stream/ticket', {
    onRequest: authn.guard({ company: true }),
    schema: { tags: ['realtime'], summary: 'Short-lived ticket for EventSource (which cannot send Authorization headers)', response: { 200: z.object({ ticket: z.string(), expiresInSeconds: z.number() }) } },
  }, async (req) => ({
    ticket: signToken(config.SIGNING_SECRET, { u: req.auth.userId, t: req.auth.companyId, r: req.auth.role } satisfies Omit<Ticket, 'exp'>, 60),
    expiresInSeconds: 60,
  }));

  app.get('/v1/stream', {
    schema: {
      tags: ['realtime'], security: [],
      summary: 'Server-Sent Events. Auth: ?ticket= from POST /v1/stream/ticket, or an Authorization header.',
      querystring: z.object({ ticket: z.string().optional() }),
    },
  }, async (req, reply) => {
    let c: { userId: string; companyId: string; role: Role };
    if (req.query.ticket) {
      const t = verifyToken<Ticket>(config.SIGNING_SECRET, req.query.ticket);
      if (!t) throw new AppError(401, 'unauthorized', 'Invalid or expired ticket');
      // The ticket only proves who asked 60 s ago. Re-check the live membership and use the stored role, not the ticket's.
      const m = await withContext(app.deps.db, { userId: t.u, companyId: t.t, role: null }, async (trx) =>
        (await sql<{ role: Role }>`select role from memberships where user_id = ${t.u} and company_id = ${t.t} and status = 'active'`.execute(trx)).rows[0]);
      if (!m) throw new AppError(401, 'unauthorized', 'Membership is no longer active');
      c = { userId: t.u, companyId: t.t, role: m.role };
    } else {
      await authn.check(req, { company: true });
      c = { userId: req.auth.userId, companyId: req.auth.companyId!, role: req.auth.role! };
    }
    const origin = req.headers.origin;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      ...(origin && origins.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    });
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.write('retry: 3000\n\n');
    send('hello', { userId: c.userId, companyId: c.companyId, at: new Date().toISOString() });
    const remove = hub.add({ ...c, send, close: () => res.end() });
    const hb = setInterval(() => send('heartbeat', { at: new Date().toISOString() }), 25_000);
    req.raw.on('close', () => {
      clearInterval(hb);
      remove();
    });
  });
};
