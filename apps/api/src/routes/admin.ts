import { sql } from 'kysely';
import { MEMBERSHIP_STATUSES, approveJoinBody, errorSchema, isoDate, needsTwoStep, okSchema, roleSchema, settingsSchema, updateMemberBody, uuid } from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { readSettings } from '../services/settings.js';
import { type ZPlugin, z } from './_zod.js';

const person = { userId: uuid, name: z.string(), email: z.string().nullable(), employer: z.string().nullable(), trade: z.string().nullable(), phone: z.string().nullable() };
const toPerson = (r: any) => ({ userId: r.user_id, name: r.full_name, email: r.email, employer: r.employer, trade: r.trade, phone: r.phone });

/** People and settings of one company. Site managers only. */
export const adminRoutes: ZPlugin = async (app) => {
  const { db, authn, hub, kc } = app.deps;
  const manager = authn.guard({ company: 'manager' });
  const tags = ['company'];

  // ---------- requests to join a site ----------
  app.get('/v1/admin/join-requests', {
    onRequest: manager,
    schema: { tags, summary: 'People waiting to join a site', response: { 200: z.array(z.object({ ...person, siteId: uuid, siteName: z.string(), requestedAt: isoDate, currentRole: roleSchema.nullable() })) } },
  }, async (req) => withContext(db, dbContext(req.auth), async (trx) =>
    (await sql<any>`select sm.site_id, sm.requested_at, s.name as site_name, m.*, u.email from site_members sm join sites s on s.id = sm.site_id
      join memberships m on m.company_id = sm.company_id and m.user_id = sm.user_id join users u on u.id = sm.user_id
      where sm.company_id = ${req.auth.companyId} and sm.status = 'pending' and m.status <> 'suspended' order by sm.requested_at`.execute(trx)).rows
      .map((r) => ({ ...toPerson(r), siteId: r.site_id, siteName: r.site_name, requestedAt: r.requested_at, currentRole: r.status === 'active' ? r.role : null }))));

  const requestParam = z.object({ siteId: uuid, userId: uuid });
  const decide = async (req: { auth: import('../auth.js').AuthInfo; params: { siteId: string; userId: string } }, role: z.infer<typeof roleSchema> | null) => {
    const a = req.auth;
    const approve = role !== null;
    const { siteId, userId } = req.params;
    const out = await withContext(db, dbContext(a), async (trx) => {
      const r = (await sql<any>`select sm.status, s.name as site_name from site_members sm join sites s on s.id = sm.site_id where sm.site_id = ${siteId} and sm.user_id = ${userId} and sm.company_id = ${a.companyId} for update of sm`.execute(trx)).rows[0];
      const m = (await sql<any>`select m.*, u.keycloak_sub from memberships m join users u on u.id = m.user_id where m.company_id = ${a.companyId} and m.user_id = ${userId} for update of m`.execute(trx)).rows[0];
      if (!r || !m) throw notFound('Request');
      if (r.status !== 'pending') throw conflict('already_decided', 'Somebody already decided on this request');
      if (m.status === 'suspended') throw conflict('suspended', 'Give this person access again in People first');
      await sql`update site_members set status = ${approve ? 'active' : 'rejected'}, decided_by = ${a.userId}, decided_at = now() where site_id = ${siteId} and user_id = ${userId}`.execute(trx);
      // The first "yes" also decides on the person. Later sites leave their role alone.
      // 'rejected' counts as new: a "no" for one site must not lose what they asked for another site.
      const isNew = m.status !== 'active';
      if (isNew) await sql`update memberships set status = ${approve ? 'active' : 'rejected'}, role = ${role ?? m.role}, updated_at = now() where id = ${m.id}`.execute(trx);
      await audit(trx, actorOf(a), approve ? 'member.approved' : 'member.rejected', { targetType: 'user', targetId: userId, metadata: { person: m.full_name, site: r.site_name, role: approve ? (isNew ? role : m.role) : undefined } });
      return { sub: m.keycloak_sub as string, isNew };
    });
    if (approve && out.isNew) await kc.setTwoStep(out.sub, needsTwoStep(role!));
    hub.toUser(userId, 'me.updated', {});
    hub.toCompany(a.companyId!, 'manager', 'people.pending', {});
    return { ok: true as const };
  };
  const responses = { 200: okSchema, 404: errorSchema, 409: errorSchema };
  app.post('/v1/admin/join-requests/:siteId/:userId/approve', { onRequest: manager, schema: { tags, params: requestParam, body: approveJoinBody, response: responses } }, async (req) => decide(req, req.body.role));
  app.post('/v1/admin/join-requests/:siteId/:userId/reject', { onRequest: manager, schema: { tags, params: requestParam, response: responses } }, async (req) => decide(req, null));

  // ---------- people ----------
  app.get('/v1/admin/members', {
    onRequest: manager,
    schema: { tags, summary: 'Everybody with access, and the sites they may enter', response: { 200: z.array(z.object({ ...person, membershipId: uuid, role: roleSchema, status: z.enum(MEMBERSHIP_STATUSES), siteIds: z.array(uuid) })) } },
  }, async (req) => withContext(db, dbContext(req.auth), async (trx) =>
    (await sql<any>`select m.*, u.email, coalesce((select json_agg(sm.site_id) from site_members sm where sm.company_id = m.company_id and sm.user_id = m.user_id and sm.status = 'active'), '[]'::json) as site_ids
      from memberships m join users u on u.id = m.user_id where m.company_id = ${req.auth.companyId} and m.status in ('active','suspended') order by m.full_name`.execute(trx)).rows
      .map((r) => ({ ...toPerson(r), membershipId: r.id, role: r.role, status: r.status, siteIds: r.site_ids }))));

  app.patch('/v1/admin/members/:id', {
    onRequest: manager,
    schema: { tags, summary: 'Change a role, or stop or restore access. You cannot change yourself, and a company keeps at least one manager.', params: z.object({ id: uuid }), body: updateMemberBody, response: responses },
  }, async (req) => {
    const a = req.auth;
    const out = await withContext(db, dbContext(a), async (trx) => {
      const m = (await sql<any>`select m.*, u.keycloak_sub from memberships m join users u on u.id = m.user_id where m.id = ${req.params.id} and m.company_id = ${a.companyId} for update of m`.execute(trx)).rows[0];
      if (!m) throw notFound('Person');
      if (!['active', 'suspended'].includes(m.status)) throw conflict('not_a_member', 'Approve the request first');
      const role = req.body.role ?? m.role;
      const status = req.body.status ?? m.status;
      if (m.user_id === a.userId && (role !== m.role || status !== m.status)) throw conflict('self_change', 'You cannot change your own role or access');
      if (m.role === 'manager' && (role !== 'manager' || status !== 'active')) {
        const n = (await sql<any>`select 1 from memberships where company_id = ${a.companyId} and role = 'manager' and status = 'active' and id <> ${m.id} limit 1`.execute(trx)).rows.length;
        if (!n) throw conflict('last_manager', 'A company needs at least one site manager');
      }
      await sql`update memberships set role = ${role}, status = ${status}, updated_at = now() where id = ${m.id}`.execute(trx);
      await audit(trx, actorOf(a), 'member.changed', { targetType: 'user', targetId: m.user_id, metadata: { person: m.full_name, from: { role: m.role, status: m.status }, to: { role, status } } });
      return { m, role, status };
    });
    await kc.setTwoStep(out.m.keycloak_sub, out.status === 'active' && needsTwoStep(out.role));
    hub.toUser(out.m.user_id, 'me.updated', {});
    // Open connections carry the role they started with. Close them so the app reconnects with the new one, or is refused.
    hub.dropUser(out.m.user_id, a.companyId!);
    return { ok: true as const };
  });

  // ---------- settings ----------
  app.get('/v1/admin/settings', { onRequest: manager, schema: { tags, response: { 200: settingsSchema } } }, async (req) => withContext(db, dbContext(req.auth), (trx) => readSettings(trx, req.auth.companyId!)));
  app.put('/v1/admin/settings', { onRequest: manager, schema: { tags, body: settingsSchema, response: { 200: settingsSchema } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      await sql`update companies set settings = ${JSON.stringify(req.body)}::jsonb where id = ${req.auth.companyId}`.execute(trx);
      await audit(trx, actorOf(req.auth), 'settings.update', { targetType: 'company', targetId: req.auth.companyId!, metadata: { ...req.body } });
      return readSettings(trx, req.auth.companyId!);
    }));
};
