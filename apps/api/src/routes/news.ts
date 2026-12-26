import { sql } from 'kysely';
import {
  NEWS_APPROVAL_POLICIES, NEWS_STATUSES, atLeast, createNewsBody, errorSchema, myNewsSchema, newsReaderSchema, newsSchema, newsStatsSchema, newsTemplateBody, newsTemplateSchema, okSchema, uuid,
} from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { addRecipients, deliverNews, type NewsRow } from '../services/news.js';
import { readSettings } from '../services/settings.js';
import { type ZPlugin, z } from './_zod.js';

const toNews = (r: any) => ({
  id: r.id, siteId: r.site_id, siteName: r.site_name ?? null, kind: r.kind, urgent: r.urgent, title: r.title, body: r.body, happensAt: r.happens_at, status: r.status,
  createdByName: r.created_by_name, createdAt: r.created_at, sentAt: r.sent_at,
});
const newsRow = sql`n.*, (select s.name from sites s where s.id = n.site_id) as site_name`;

export const newsRoutes: ZPlugin = async (app) => {
  const { db, authn, hub } = app.deps;
  const deps = app.deps;
  const member = authn.guard({ company: true });
  const sender = authn.guard({ company: 'supervisor' });
  const manager = authn.guard({ company: 'manager' });
  const idParam = z.object({ id: uuid });

  // ---------- reading ----------
  app.get('/v1/news', {
    onRequest: member,
    schema: { tags: ['news'], summary: 'News sent to me', querystring: z.object({ siteId: uuid.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), response: { 200: z.array(myNewsSchema) } },
  }, async (req) => withContext(db, dbContext(req.auth), async (trx) =>
    (await sql<any>`select ${newsRow}, r.read_at from news n join news_recipients r on r.news_id = n.id and r.user_id = ${req.auth.userId}
      where n.company_id = ${req.auth.companyId} and n.status = 'sent' and (${req.query.siteId ?? null}::uuid is null or n.site_id is null or n.site_id = ${req.query.siteId ?? null})
      order by n.sent_at desc limit ${req.query.limit}`.execute(trx)).rows.map((r) => ({ ...toNews(r), readAt: r.read_at }))));

  const mine = async (req: { auth: import('../auth.js').AuthInfo; params: { id: string } }, read: boolean) => withContext(db, dbContext(req.auth), async (trx) => {
    await sql`update news_recipients set delivered_at = coalesce(delivered_at, now()), delivered_via = coalesce(delivered_via, 'opened'), read_at = ${read ? sql`coalesce(read_at, now())` : sql`read_at`}
      where news_id = ${req.params.id} and user_id = ${req.auth.userId}`.execute(trx);
    const r = (await sql<any>`select ${newsRow}, r.read_at from news n join news_recipients r on r.news_id = n.id and r.user_id = ${req.auth.userId} where n.id = ${req.params.id}`.execute(trx)).rows[0];
    if (!r) throw notFound('News');
    return { ...toNews(r), readAt: r.read_at };
  });
  app.get('/v1/news/:id', { onRequest: member, schema: { tags: ['news'], summary: 'One item, as fetched by the phone after a push. Marks it delivered.', params: idParam, response: { 200: myNewsSchema, 404: errorSchema } } }, async (req) => mine(req, false));
  app.post('/v1/news/:id/read', { onRequest: member, schema: { tags: ['news'], summary: 'I have read this. Pressing twice changes nothing.', params: idParam, response: { 200: myNewsSchema, 404: errorSchema } } }, async (req) => {
    const out = await mine(req, true);
    hub.toCompany(req.auth.companyId!, 'supervisor', 'news.read', { newsId: out.id });
    return out;
  });

  // ---------- sending ----------
  app.post('/v1/news', {
    onRequest: sender,
    schema: { tags: ['news'], summary: 'Send news to a site, or to every site. If the company wants approval, news from a supervisor waits for a site manager.', body: createNewsBody, response: { 201: newsSchema, 422: errorSchema } },
  }, async (req, reply) => {
    const a = req.auth;
    const b = req.body;
    const { row, people } = await withContext(db, dbContext(a), async (trx) => {
      const waits = (await readSettings(trx, a.companyId!)).newsApproval === 'requires_approval' && !atLeast(a.role!, 'manager');
      const n = (await sql<any>`insert into news (company_id, site_id, kind, urgent, title, body, happens_at, include_subcontractors, status, created_by, created_by_name)
        values (${a.companyId}, ${b.siteId}, ${b.kind}, ${b.urgent}, ${b.title}, ${b.body}, ${b.happensAt}, ${b.includeSubcontractors}, ${waits ? 'pending_approval' : 'sent'}, ${a.userId}, ${a.actorName}) returning *`.execute(trx)).rows[0];
      await audit(trx, actorOf(a), 'news.create', { targetType: 'news', targetId: n.id, metadata: { kind: b.kind, urgent: b.urgent, waits } });
      const people = waits ? [] : await addRecipients(trx, n as NewsRow);
      if (!waits) await audit(trx, actorOf(a), 'news.send', { targetType: 'news', targetId: n.id, metadata: { sentTo: people.length } });
      return { row: (await sql<any>`select ${newsRow} from news n where n.id = ${n.id}`.execute(trx)).rows[0], people };
    });
    if (row.status === 'sent') await deliverNews(deps, dbContext(a), row.id, people);
    hub.toCompany(a.companyId!, 'supervisor', row.status === 'sent' ? 'news.read' : 'news.pending', { newsId: row.id });
    return reply.status(201).send(toNews(row));
  });

  const decide = async (req: { auth: import('../auth.js').AuthInfo; params: { id: string } }, approve: boolean, reason: string | null) => {
    const a = req.auth;
    const { row, people } = await withContext(db, dbContext(a), async (trx) => {
      const n = (await sql<any>`select * from news where id = ${req.params.id} for update`.execute(trx)).rows[0];
      if (!n) throw notFound('News');
      if (n.status !== 'pending_approval') throw conflict('not_pending', 'Somebody already decided on this news');
      await sql`update news set status = ${approve ? 'sent' : 'rejected'}, decided_by = ${a.userId}, decided_by_name = ${a.actorName}, decided_at = now(), reject_reason = ${reason} where id = ${n.id}`.execute(trx);
      await audit(trx, actorOf(a), approve ? 'news.approve' : 'news.reject', { targetType: 'news', targetId: n.id, metadata: reason ? { reason } : {} });
      const people = approve ? await addRecipients(trx, n as NewsRow) : [];
      if (approve) await audit(trx, actorOf(a), 'news.send', { targetType: 'news', targetId: n.id, metadata: { sentTo: people.length } });
      return { row: (await sql<any>`select ${newsRow} from news n where n.id = ${n.id}`.execute(trx)).rows[0], people };
    });
    if (approve) await deliverNews(deps, dbContext(a), row.id, people);
    hub.toCompany(a.companyId!, 'supervisor', 'news.read', { newsId: row.id });
    return toNews(row);
  };
  app.post('/v1/news/:id/approve', { onRequest: manager, schema: { tags: ['news'], params: idParam, response: { 200: newsSchema, 404: errorSchema, 409: errorSchema } } }, async (req) => decide(req, true, null));
  app.post('/v1/news/:id/reject', { onRequest: manager, schema: { tags: ['news'], params: idParam, body: z.object({ reason: z.string().trim().max(300).default('') }), response: { 200: newsSchema, 404: errorSchema, 409: errorSchema } } }, async (req) => decide(req, false, req.body.reason || null));

  // ---------- who has read it ----------
  app.get('/v1/console/news', {
    onRequest: sender,
    schema: { tags: ['news'], summary: 'All news for my sites with read counts', querystring: z.object({ status: z.enum(NEWS_STATUSES).optional(), siteId: uuid.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), response: { 200: z.array(newsStatsSchema) } },
  }, async (req) => withContext(db, dbContext(req.auth), async (trx) =>
    (await sql<any>`select ${newsRow}, (select count(*) from news_recipients r where r.news_id = n.id)::int as sent_to, (select count(*) from news_recipients r where r.news_id = n.id and r.read_at is not null)::int as read
      from news n where n.company_id = ${req.auth.companyId} and (${req.query.status ?? null}::text is null or n.status = ${req.query.status ?? null}) and (${req.query.siteId ?? null}::uuid is null or n.site_id is null or n.site_id = ${req.query.siteId ?? null})
      order by n.created_at desc limit ${req.query.limit}`.execute(trx)).rows.map((r) => ({ ...toNews(r), includeSubcontractors: r.include_subcontractors, sentTo: r.sent_to, read: r.read }))));

  app.get('/v1/console/news/:id/readers', { onRequest: sender, schema: { tags: ['news'], summary: 'Who got it and who has read it. People who have not read it come first.', params: idParam, response: { 200: z.array(newsReaderSchema), 404: errorSchema } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      if (!(await sql`select 1 from news where id = ${req.params.id}`.execute(trx)).rows.length) throw notFound('News');
      return (await sql<any>`select r.user_id, m.full_name, m.employer, m.role, r.delivered_at, r.read_at from news_recipients r join memberships m on m.user_id = r.user_id and m.company_id = r.company_id
        where r.news_id = ${req.params.id} order by (r.read_at is not null), m.full_name`.execute(trx)).rows.map((r) => ({ userId: r.user_id, name: r.full_name, employer: r.employer, role: r.role, deliveredAt: r.delivered_at, readAt: r.read_at }));
    }));

  app.get('/v1/console/news-policy', { onRequest: sender, schema: { tags: ['news'], summary: 'Will my news go out now, or wait for a site manager?', response: { 200: z.object({ newsApproval: z.enum(NEWS_APPROVAL_POLICIES) }) } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => ({ newsApproval: atLeast(req.auth.role!, 'manager') ? ('none' as const) : (await readSettings(trx, req.auth.companyId!)).newsApproval })));

  // ---------- templates ----------
  const toTemplate = (r: any) => ({ id: r.id, name: r.name, kind: r.kind, title: r.title, body: r.body, urgent: r.urgent });
  app.get('/v1/news-templates', { onRequest: sender, schema: { tags: ['news'], response: { 200: z.array(newsTemplateSchema) } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => (await sql<any>`select * from news_templates where company_id = ${req.auth.companyId} order by name`.execute(trx)).rows.map(toTemplate)));
  app.post('/v1/news-templates', { onRequest: manager, schema: { tags: ['news'], body: newsTemplateBody, response: { 201: newsTemplateSchema } } }, async (req, reply) => {
    const b = req.body;
    const r = await withContext(db, dbContext(req.auth), async (trx) => {
      const r = (await sql<any>`insert into news_templates (company_id, name, kind, title, body, urgent) values (${req.auth.companyId}, ${b.name}, ${b.kind}, ${b.title}, ${b.body}, ${b.urgent}) returning *`.execute(trx)).rows[0];
      await audit(trx, actorOf(req.auth), 'template.change', { targetType: 'news_template', targetId: r.id, metadata: { added: b.name } });
      return r;
    });
    return reply.status(201).send(toTemplate(r));
  });
  app.put('/v1/news-templates/:id', { onRequest: manager, schema: { tags: ['news'], params: idParam, body: newsTemplateBody, response: { 200: newsTemplateSchema, 404: errorSchema } } }, async (req) => {
    const b = req.body;
    return withContext(db, dbContext(req.auth), async (trx) => {
      const r = (await sql<any>`update news_templates set name = ${b.name}, kind = ${b.kind}, title = ${b.title}, body = ${b.body}, urgent = ${b.urgent} where id = ${req.params.id} and company_id = ${req.auth.companyId} returning *`.execute(trx)).rows[0];
      if (!r) throw notFound('Template');
      await audit(trx, actorOf(req.auth), 'template.change', { targetType: 'news_template', targetId: r.id, metadata: { changed: b.name } });
      return toTemplate(r);
    });
  });
  app.delete('/v1/news-templates/:id', { onRequest: manager, schema: { tags: ['news'], params: idParam, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    await withContext(db, dbContext(req.auth), async (trx) => {
      const r = (await sql<any>`delete from news_templates where id = ${req.params.id} and company_id = ${req.auth.companyId} returning name`.execute(trx)).rows[0];
      if (!r) throw notFound('Template');
      await audit(trx, actorOf(req.auth), 'template.change', { targetType: 'news_template', targetId: req.params.id, metadata: { removed: r.name } });
    });
    return { ok: true as const };
  });
};
