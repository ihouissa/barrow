import { sql } from 'kysely';
import { addMemberBody, companyBody, deleteCompanyBody, errorSchema, isoDate, needsTwoStep, okSchema, uuid } from '@barrow/shared';
import { actorOf, platformContext } from '../auth.js';
import { withContext } from '../db.js';
import { conflict, notFound, AppError } from '../errors.js';
import { archiveAudit } from '../services/archive.js';
import { audit } from '../services/audit.js';
import { buildCompanyExport } from '../services/export.js';
import { type ZPlugin, z } from './_zod.js';

export const platformRoutes: ZPlugin = async (app) => {
  const deps = app.deps;
  const { db, authn, storage, kc } = deps;
  const plat = authn.guard({ platform: true });
  const tag = ['platform'];

  app.get('/v1/platform/companies', {
    onRequest: plat,
    schema: { tags: tag, response: { 200: z.array(z.object({ id: uuid, slug: z.string(), name: z.string(), type: z.string(), members: z.number(), sites: z.number(), createdAt: isoDate })) } },
  }, async (req) => withContext(db, platformContext(req.auth), async (trx) =>
    (await sql<any>`select t.*, (select count(*) from memberships m where m.company_id = t.id and m.status = 'active')::int as members,
      (select count(*) from sites s where s.company_id = t.id)::int as sites from companies t order by t.name`.execute(trx)).rows
      .map((r: any) => ({ id: r.id, slug: r.slug, name: r.name, type: r.type, members: r.members, sites: r.sites, createdAt: r.created_at }))));

  app.post('/v1/platform/companies', {
    onRequest: plat,
    schema: { tags: tag, summary: 'Add a company. Then add its first site manager with POST /v1/platform/companies/:id/members.', body: companyBody, response: { 201: z.object({ id: uuid }), 409: errorSchema } },
  }, async (req, reply) => {
    const b = req.body;
    const id = await withContext(db, platformContext(req.auth), async (trx) => {
      const r = (await sql<any>`insert into companies (slug, name, type) values (${b.slug}, ${b.name}, ${b.type}) returning id`.execute(trx)).rows[0];
      await audit(trx, actorOf(req.auth, r.id), 'company.create', { targetType: 'company', targetId: r.id, companyId: r.id, metadata: { name: b.name, slug: b.slug } });
      return r.id as string;
    });
    return reply.status(201).send({ id });
  });

  app.post('/v1/platform/companies/:id/members', {
    onRequest: plat,
    schema: { tags: tag, summary: 'Add an existing user (by email, must have signed in once) as an active member, for example the first site manager', params: z.object({ id: uuid }), body: addMemberBody, response: { 201: okSchema, 404: errorSchema, 409: errorSchema } },
  }, async (req, reply) => {
    const b = req.body;
    const sub = await withContext(db, platformContext(req.auth), async (trx) => {
      const u = (await sql<any>`select id, keycloak_sub, display_name, email from users where lower(email) = lower(${b.email})`.execute(trx)).rows[0];
      if (!u) throw notFound('User (they must sign up in Keycloak and sign in once first)');
      const t = (await sql`select 1 from companies where id = ${req.params.id}`.execute(trx)).rows.length;
      if (!t) throw notFound('Company');
      const ex = (await sql`select 1 from memberships where company_id = ${req.params.id} and user_id = ${u.id}`.execute(trx)).rows.length;
      if (ex) throw conflict('exists', 'User already has a membership in this company');
      const m = (await sql<any>`insert into memberships (company_id, user_id, role, status, full_name) values (${req.params.id}, ${u.id}, ${b.role}, 'active', ${u.display_name ?? u.email}) returning id`.execute(trx)).rows[0];
      await audit(trx, actorOf(req.auth, req.params.id), 'member.approved', { targetType: 'membership', targetId: m.id, companyId: req.params.id, metadata: { via: 'platform', role: b.role } });
      return u.keycloak_sub as string;
    });
    await kc.setTwoStep(sub, needsTwoStep(b.role));
    return reply.status(201).send({ ok: true as const });
  });

  app.get('/v1/platform/companies/:id/export', {
    onRequest: plat,
    schema: { tags: tag, summary: 'Full export of any company. Recorded in that company\'s change log.', params: z.object({ id: uuid }) },
  }, async (req, reply) => {
    const exists = await withContext(db, platformContext(req.auth), async (trx) => (await sql`select 1 from companies where id = ${req.params.id}`.execute(trx)).rows.length > 0);
    if (!exists) throw notFound('Company');
    const { zip, counts } = await buildCompanyExport(deps, req.params.id, req.auth.userId);
    await withContext(db, platformContext(req.auth), (trx) => audit(trx, actorOf(req.auth, req.params.id), 'company.export', { targetType: 'company', targetId: req.params.id, companyId: req.params.id, metadata: { counts, bytes: zip.length, by: 'platform_admin' } }));
    return reply.header('content-type', 'application/zip').header('content-disposition', 'attachment; filename="barrow-export.zip"').send(Buffer.from(zip));
  });

  app.delete('/v1/platform/companies/:id', {
    onRequest: plat,
    schema: {
      tags: tag,
      summary: 'Delete a company and all its data (cascade) and photos. Change log rows are kept. Export first.',
      params: z.object({ id: uuid }), body: deleteCompanyBody, response: { 200: z.object({ ok: z.literal(true), photosDeleted: z.number() }), 404: errorSchema },
    },
  }, async (req) => {
    await withContext(db, platformContext(req.auth), async (trx) => {
      const t = (await sql<any>`select name from companies where id = ${req.params.id} for update`.execute(trx)).rows[0];
      if (!t) throw notFound('Company');
      if (t.name !== req.body.confirmName) throw new AppError(400, 'confirm_mismatch', 'confirmName must equal the company name');
      await audit(trx, actorOf(req.auth, req.params.id), 'company.delete', { targetType: 'company', targetId: req.params.id, companyId: req.params.id, metadata: { name: t.name } });
      await sql`delete from companies where id = ${req.params.id}`.execute(trx);
      // Identities with no remaining membership are removed (they are re-created on next sign-in).
      await sql`delete from users u where not u.is_platform_admin and not exists (select 1 from memberships m where m.user_id = u.id)`.execute(trx);
    });
    const photosDeleted = await storage.deleteFilePrefix(`companies/${req.params.id}/`);
    return { ok: true as const, photosDeleted };
  });

  app.post('/v1/platform/audit/archive', {
    onRequest: plat,
    schema: { tags: tag, summary: 'Archive all un-archived audit rows (every chain) to the object-lock bucket now', response: { 200: z.object({ batches: z.array(z.object({ chainKey: z.string(), fromSeq: z.number(), toSeq: z.number(), rows: z.number(), objectKey: z.string(), retainUntil: isoDate })) }) } },
  }, async (req) => archiveAudit(deps, {}, req.auth.actorName, req.auth.userId));

  app.get('/v1/platform/audit/verify', {
    onRequest: plat,
    schema: { tags: tag, summary: 'Verify every audit hash chain', response: { 200: z.array(z.object({ chainKey: z.string(), ok: z.boolean(), rowsChecked: z.number(), brokenAtSeq: z.number().nullable() })) } },
  }, async (req) => withContext(db, platformContext(req.auth), async (trx) => {
    const chains = (await sql<any>`select distinct chain_key from audit_log order by 1`.execute(trx)).rows;
    const out = [];
    for (const c of chains) {
      const r = (await sql<any>`select * from audit_verify(${c.chain_key})`.execute(trx)).rows[0];
      out.push({ chainKey: c.chain_key, ok: r.ok, rowsChecked: Number(r.rows_checked), brokenAtSeq: r.broken_at == null ? null : Number(r.broken_at) });
    }
    return out;
  }));
};
