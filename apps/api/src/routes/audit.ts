import { sql } from 'kysely';
import { AUDIT_EVENTS, auditQuery, auditRowSchema, auditVerifySchema, type AuditAction } from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { audit } from '../services/audit.js';
import { toCsv } from '../services/csv.js';
import { buildCompanyExport } from '../services/export.js';
import { type ZPlugin, z } from './_zod.js';

const toRow = (r: any) => ({ seq: r.seq, action: r.action, actorUserId: r.actor_user_id, actorName: r.actor_name, actorRole: r.actor_role, targetType: r.target_type, targetId: r.target_id, metadata: r.metadata, createdAt: r.created_at, hash: r.hash });

async function search(trx: Trx, companyId: string, q: z.infer<typeof auditQuery>) {
  const c = [sql`company_id = ${companyId}`];
  if (q.action) c.push(sql`action = ${q.action}`);
  if (q.actorUserId) c.push(sql`actor_user_id = ${q.actorUserId}`);
  if (q.from) c.push(sql`created_at >= ${q.from}`);
  if (q.to) c.push(sql`created_at <= ${q.to}`);
  return (await sql<any>`select * from audit_log where ${sql.join(c, sql` and `)} order by seq desc limit ${q.limit} offset ${q.offset}`.execute(trx)).rows;
}

/** The change log and the full export. Site managers only. */
export const auditRoutes: ZPlugin = async (app) => {
  const { db, authn } = app.deps;
  const manager = authn.guard({ company: 'manager' });
  const tags = ['change log'];

  app.get('/v1/admin/audit', { onRequest: manager, schema: { tags, summary: 'Who changed what, newest first', querystring: auditQuery, response: { 200: z.array(auditRowSchema) } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => (await search(trx, req.auth.companyId!, req.query)).map(toRow)));

  app.get('/v1/admin/audit.csv', { onRequest: manager, schema: { tags, summary: 'The change log as a spreadsheet file (newest 5000 rows)', querystring: auditQuery } }, async (req, reply) => {
    const csv = await withContext(db, dbContext(req.auth), async (trx) => {
      const rows = await search(trx, req.auth.companyId!, { ...req.query, limit: 5000, offset: 0 });
      await audit(trx, actorOf(req.auth), 'audit.export', { metadata: { rows: rows.length } });
      return toCsv(['number', 'time', 'what', 'who', 'role', 'item', 'item id', 'details'], rows.map((r) => [r.seq, r.created_at, AUDIT_EVENTS[r.action as AuditAction] ?? r.action, r.actor_name, r.actor_role, r.target_type, r.target_id, JSON.stringify(r.metadata)]));
    });
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', 'attachment; filename="barrow-change-log.csv"').send(csv);
  });

  app.get('/v1/admin/audit/verify', { onRequest: manager, schema: { tags, summary: 'Recompute the hash chain and report the first broken row, if any', response: { 200: auditVerifySchema } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      const r = (await sql<any>`select * from audit_verify(${req.auth.companyId!})`.execute(trx)).rows[0];
      await audit(trx, actorOf(req.auth), 'audit.verify', { metadata: { ok: r.ok, rows: r.rows_checked } });
      return { ok: r.ok, rowsChecked: Number(r.rows_checked), brokenAtSeq: r.broken_at == null ? null : Number(r.broken_at), headHash: r.head_hash };
    }));

  app.get('/v1/admin/export', { onRequest: manager, schema: { tags, summary: 'Everything this company owns: JSON files and photos in one zip' } }, async (req, reply) => {
    const { zip, counts } = await buildCompanyExport(app.deps, req.auth.companyId!, req.auth.userId);
    await withContext(db, dbContext(req.auth), (trx) => audit(trx, actorOf(req.auth), 'company.export', { targetType: 'company', targetId: req.auth.companyId!, metadata: { counts, bytes: zip.length } }));
    return reply.header('content-type', 'application/zip').header('content-disposition', 'attachment; filename="barrow-export.zip"').send(Buffer.from(zip));
  });
};
