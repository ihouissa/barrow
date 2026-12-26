import { sql } from 'kysely';
import {
  errorSchema, joinRequestBody, meSchema, newsTopicsBody, okSchema, publicSiteSchema, pushSubscriptionBody, settingsSchema, type Site,
} from '@barrow/shared';
import { dbContext, type AuthInfo } from '../auth.js';
import { withContext, type Db } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { readSettings } from '../services/settings.js';
import { type ZPlugin, z } from './_zod.js';

export const areasOf = sql`coalesce((select json_agg(json_build_object('id', a.id, 'name', a.name) order by a.position, a.name) from areas a where a.site_id = s.id and a.archived_at is null), '[]'::json)`;
export const toSite = (r: any, companyName: string): Site => ({ id: r.id, companyId: r.company_id, companyName, name: r.name, address: r.address, lat: r.lat, lng: r.lng, status: r.status, areas: r.areas });

/** The busiest site comes first, so the apps open on it. Each company is read in its own security context, so this never needs a cross-company query. */
async function sitesOf(db: Db, a: AuthInfo, m: AuthInfo['memberships'][number]): Promise<Site[]> {
  if (m.status !== 'active') return [];
  return withContext(db, { userId: a.userId, companyId: m.companyId, role: m.role }, async (trx) =>
    (await sql<any>`select s.*, ${areasOf} as areas from sites s order by s.status, (select max(n.client_created_at) from notes n where n.site_id = s.id) desc nulls last, s.name`.execute(trx)).rows.map((r) => toSite(r, m.companyName)));
}

export const meRoutes: ZPlugin = async (app) => {
  const { db, authn, push, hub } = app.deps;

  app.get('/health', { schema: { tags: ['system'], security: [] } }, async () => {
    await sql`select 1`.execute(db);
    return { ok: true };
  });

  app.get('/v1/me', { onRequest: authn.guard(), schema: { tags: ['me'], summary: 'Who I am, my companies, and every site I may enter', response: { 200: meSchema } } }, async (req) => {
    const a = req.auth;
    const requests = await withContext(db, { userId: a.userId, companyId: null, role: null }, async (trx) =>
      (await sql<any>`select sm.site_id, sm.status, p.site_name, p.company_name from site_members sm join app_public_sites() p on p.site_id = sm.site_id where sm.user_id = ${a.userId} and sm.status <> 'active' order by sm.requested_at`.execute(trx)).rows);
    return {
      user: { id: a.userId, email: a.email, displayName: a.displayName, isPlatformAdmin: a.isPlatformAdmin },
      memberships: await Promise.all(a.memberships.map(async (m) => ({ id: m.id, companyId: m.companyId, companyName: m.companyName, role: m.role, status: m.status, sites: await sitesOf(db, a, m) }))),
      requests: requests.map((r: any) => ({ siteId: r.site_id, siteName: r.site_name, companyName: r.company_name, status: r.status })),
    };
  });

  app.get('/v1/sites/public', {
    onRequest: authn.guard(),
    schema: { tags: ['me'], summary: 'Sites a signed-in person can ask to join. Names only.', response: { 200: z.array(publicSiteSchema) } },
  }, async () => (await sql<any>`select * from app_public_sites()`.execute(db)).rows.map((r) => ({ siteId: r.site_id, siteName: r.site_name, companyId: r.company_id, companyName: r.company_name })));

  app.post('/v1/join-requests', {
    onRequest: authn.guard(),
    schema: { tags: ['me'], summary: 'Ask to join a site. A site manager approves it. Asking again after a "no" is allowed.', body: joinRequestBody, response: { 201: okSchema, 404: errorSchema, 409: errorSchema } },
  }, async (req, reply) => {
    const b = req.body;
    const a = req.auth;
    const site = (await sql<any>`select * from app_public_sites() where site_id = ${b.siteId}`.execute(db)).rows[0];
    if (!site) throw notFound('Site');
    const companyId = site.company_id as string;
    // The company context is set only to write this request; no company data is read.
    await withContext(db, { userId: a.userId, companyId, role: null }, async (trx) => {
      const m = (await sql<any>`select id, status from memberships where company_id = ${companyId} and user_id = ${a.userId}`.execute(trx)).rows[0];
      if (m?.status === 'suspended') throw conflict('suspended', 'Your access to this company is stopped. Talk to the site manager.');
      if (!m) {
        await sql`insert into memberships (company_id, user_id, role, status, full_name, employer, trade, phone) values (${companyId}, ${a.userId}, 'worker', 'pending', ${b.fullName}, ${b.employer}, ${b.trade}, ${b.phone})`.execute(trx);
      } else if (m.status === 'rejected') {
        await sql`update memberships set status = 'pending', full_name = ${b.fullName}, employer = ${b.employer}, trade = ${b.trade}, phone = ${b.phone}, requested_at = now(), updated_at = now() where id = ${m.id}`.execute(trx);
      }
      const sm = (await sql<any>`select status from site_members where site_id = ${b.siteId} and user_id = ${a.userId}`.execute(trx)).rows[0];
      if (sm?.status === 'pending') throw conflict('already_requested', 'You already asked to join this site');
      if (sm?.status === 'active') throw conflict('already_member', 'You are already on this site');
      if (sm) await sql`update site_members set status = 'pending', requested_at = now() where site_id = ${b.siteId} and user_id = ${a.userId}`.execute(trx);
      else await sql`insert into site_members (site_id, company_id, user_id, status) values (${b.siteId}, ${companyId}, ${a.userId}, 'pending')`.execute(trx);
      await audit(trx, { userId: a.userId, name: b.fullName, role: null, companyId }, 'member.join_requested', { targetType: 'site', targetId: b.siteId, metadata: { site: site.site_name, employer: b.employer, trade: b.trade } });
    });
    hub.toCompany(companyId, 'manager', 'people.pending', {});
    return reply.status(201).send({ ok: true as const });
  });

  const member = authn.guard({ company: true });
  app.get('/v1/settings/public', {
    onRequest: member,
    schema: { tags: ['me'], summary: 'Company settings the phone app shows', response: { 200: settingsSchema.pick({ siteContact: true, emergencyNumber: true, timeZone: true }) } },
  }, async (req) => withContext(db, dbContext(req.auth), (trx) => readSettings(trx, req.auth.companyId!)));

  app.get('/v1/me/news-topics', { onRequest: member, schema: { tags: ['me'], response: { 200: newsTopicsBody } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => ({ topics: (await sql<any>`select news_topics from memberships where company_id = ${req.auth.companyId} and user_id = ${req.auth.userId}`.execute(trx)).rows[0]?.news_topics ?? null })));
  app.put('/v1/me/news-topics', { onRequest: member, schema: { tags: ['me'], summary: 'Choose news topics (null = all). Urgent news always arrives.', body: newsTopicsBody, response: { 200: newsTopicsBody } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      await sql`update memberships set news_topics = ${req.body.topics}::text[], updated_at = now() where company_id = ${req.auth.companyId} and user_id = ${req.auth.userId}`.execute(trx);
      return { topics: req.body.topics };
    }));

  // ---- web push ----
  app.get('/v1/push/key', { schema: { tags: ['push'], security: [], response: { 200: z.object({ publicKey: z.string() }) } } }, async () => ({ publicKey: push.publicKey }));
  app.post('/v1/push/subscriptions', { onRequest: authn.guard(), schema: { tags: ['push'], body: pushSubscriptionBody, response: { 200: okSchema } } }, async (req) => {
    const s = req.body;
    // The browser endpoint is unguessable. If another account used this phone before, the subscription moves to the person now signed in.
    await withContext(db, { userId: req.auth.userId, companyId: null, role: null, platform: true }, (trx) =>
      sql`insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values (${req.auth.userId}, ${s.endpoint}, ${s.keys.p256dh}, ${s.keys.auth}, ${s.userAgent ?? null})
        on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id`.execute(trx));
    return { ok: true as const };
  });
  app.delete('/v1/push/subscriptions', { onRequest: authn.guard(), schema: { tags: ['push'], body: z.object({ endpoint: z.string().url() }), response: { 200: okSchema } } }, async (req) => {
    await withContext(db, { userId: req.auth.userId, companyId: null, role: null }, (trx) => sql`delete from push_subscriptions where endpoint = ${req.body.endpoint} and user_id = ${req.auth.userId}`.execute(trx));
    return { ok: true as const };
  });
};
