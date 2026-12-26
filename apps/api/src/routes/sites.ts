import { sql } from 'kysely';
import { areaBody, areaSchema, errorSchema, okSchema, siteBody, sitePersonSchema, siteSchema, uuid } from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { areasOf, toSite } from './me.js';
import { type ZPlugin, z } from './_zod.js';

export const siteRoutes: ZPlugin = async (app) => {
  const { db, authn, hub } = app.deps;
  const member = authn.guard({ company: true });
  const supervisor = authn.guard({ company: 'supervisor' });
  const manager = authn.guard({ company: 'manager' });
  const idParam = z.object({ id: uuid });
  const read = async (trx: Trx, id: string, companyName: string) => {
    const r = (await sql<any>`select s.*, ${areasOf} as areas from sites s where s.id = ${id}`.execute(trx)).rows[0];
    if (!r) throw notFound('Site');
    return toSite(r, companyName);
  };

  app.get('/v1/sites/:id/people', { onRequest: member, schema: { tags: ['sites'], summary: 'Who is on this site: name, role, employer and trade. No contact details.', params: idParam, response: { 200: z.array(sitePersonSchema), 404: errorSchema } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      await read(trx, req.params.id, '');
      return (await sql<any>`select m.user_id, m.full_name, m.role, m.employer, m.trade from memberships m where m.company_id = ${req.auth.companyId} and m.status = 'active'
        and (m.role = 'manager' or exists (select 1 from site_members sm where sm.site_id = ${req.params.id} and sm.user_id = m.user_id and sm.status = 'active')) order by m.full_name`.execute(trx)).rows
        .map((r) => ({ userId: r.user_id, name: r.full_name, role: r.role, employer: r.employer, trade: r.trade }));
    }));

  app.post('/v1/sites', { onRequest: manager, schema: { tags: ['sites'], summary: 'Add a site', body: siteBody, response: { 201: siteSchema, 409: errorSchema } } }, async (req, reply) => {
    const b = req.body;
    const site = await withContext(db, dbContext(req.auth), async (trx) => {
      const id = (await sql<any>`insert into sites (company_id, name, address, lat, lng, status) values (${req.auth.companyId}, ${b.name}, ${b.address}, ${b.lat}, ${b.lng}, ${b.status}) returning id`.execute(trx)).rows[0].id;
      await audit(trx, actorOf(req.auth), 'site.create', { targetType: 'site', targetId: id, metadata: { name: b.name } });
      return read(trx, id, req.auth.companyName!);
    });
    return reply.status(201).send(site);
  });
  app.put('/v1/sites/:id', { onRequest: manager, schema: { tags: ['sites'], summary: 'Change a site. A finished site stays readable but nobody new can ask to join.', params: idParam, body: siteBody, response: { 200: siteSchema, 404: errorSchema, 409: errorSchema } } }, async (req) => {
    const b = req.body;
    return withContext(db, dbContext(req.auth), async (trx) => {
      await sql`update sites set name = ${b.name}, address = ${b.address}, lat = ${b.lat}, lng = ${b.lng}, status = ${b.status} where id = ${req.params.id}`.execute(trx);
      const site = await read(trx, req.params.id, req.auth.companyName!);
      await audit(trx, actorOf(req.auth), 'site.update', { targetType: 'site', targetId: site.id, metadata: { name: b.name, status: b.status } });
      return site;
    });
  });

  app.post('/v1/sites/:id/areas', { onRequest: supervisor, schema: { tags: ['sites'], summary: 'Add an area, for example "Level 3, east stair"', params: idParam, body: areaBody, response: { 201: areaSchema, 404: errorSchema, 409: errorSchema } } }, async (req, reply) => {
    const area = await withContext(db, dbContext(req.auth), async (trx) => {
      const s = await read(trx, req.params.id, '');
      const r = (await sql<any>`insert into areas (company_id, site_id, name, position) values (${req.auth.companyId}, ${s.id}, ${req.body.name}, (select coalesce(max(position), 0) + 1 from areas where site_id = ${s.id})) returning id, name`.execute(trx)).rows[0];
      await audit(trx, actorOf(req.auth), 'area.change', { targetType: 'site', targetId: s.id, metadata: { added: r.name } });
      return r;
    });
    return reply.status(201).send(area);
  });
  app.delete('/v1/areas/:id', { onRequest: supervisor, schema: { tags: ['sites'], summary: 'Stop using an area. Old notes and issues keep its name.', params: idParam, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    await withContext(db, dbContext(req.auth), async (trx) => {
      const r = (await sql<any>`update areas set archived_at = now() where id = ${req.params.id} and archived_at is null returning site_id, name`.execute(trx)).rows[0];
      if (!r) throw notFound('Area');
      await audit(trx, actorOf(req.auth), 'area.change', { targetType: 'site', targetId: r.site_id, metadata: { removed: r.name } });
    });
    return { ok: true as const };
  });

  /** Put an existing member on a site, or take them off it. */
  const personParam = z.object({ id: uuid, userId: uuid });
  app.put('/v1/sites/:id/people/:userId', { onRequest: manager, schema: { tags: ['sites'], params: personParam, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    await withContext(db, dbContext(req.auth), async (trx) => {
      const s = await read(trx, req.params.id, '');
      const m = (await sql<any>`select full_name from memberships where company_id = ${req.auth.companyId} and user_id = ${req.params.userId} and status = 'active'`.execute(trx)).rows[0];
      if (!m) throw notFound('Person');
      await sql`insert into site_members (site_id, company_id, user_id, status, decided_by, decided_at) values (${s.id}, ${req.auth.companyId}, ${req.params.userId}, 'active', ${req.auth.userId}, now())
        on conflict (site_id, user_id) do update set status = 'active', decided_by = excluded.decided_by, decided_at = now()`.execute(trx);
      await audit(trx, actorOf(req.auth), 'member.changed', { targetType: 'user', targetId: req.params.userId, metadata: { person: m.full_name, addedTo: s.name } });
    });
    hub.toUser(req.params.userId, 'me.updated', {});
    return { ok: true as const };
  });
  app.delete('/v1/sites/:id/people/:userId', { onRequest: manager, schema: { tags: ['sites'], params: personParam, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    await withContext(db, dbContext(req.auth), async (trx) => {
      const s = await read(trx, req.params.id, '');
      const r = await sql`delete from site_members where site_id = ${s.id} and user_id = ${req.params.userId} returning user_id`.execute(trx);
      if (!r.rows.length) throw notFound('Person');
      await audit(trx, actorOf(req.auth), 'member.changed', { targetType: 'user', targetId: req.params.userId, metadata: { removedFrom: s.name } });
    });
    hub.toUser(req.params.userId, 'me.updated', {});
    return { ok: true as const };
  });
};
