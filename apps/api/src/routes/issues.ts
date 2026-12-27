import { sql, type RawBuilder } from 'kysely';
import {
  atLeast, closeBody, commentBody, createIssueBody, createIssueResponse, errorSchema, issueDetailSchema, issueList, issueQuery, okSchema, ownerBody, statusBody, uuid, type AuditAction, type Issue,
} from '@barrow/shared';
import { actorOf, dbContext, type AuthInfo } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { filesOf, removeFilesOf, withFileLinks } from '../services/files.js';
import { photosOf, removePhotosOf } from '../services/photos.js';
import { recordingsOf, removeRecordingsOf, withLinks } from '../services/recordings.js';
import { withUrls } from '../services/signedUrl.js';
import { like } from './notes.js';
import { type ZPlugin, z } from './_zod.js';

type EventType = 'reported' | 'from_note' | 'owner' | 'status' | 'comment' | 'closed' | 'shared';
export async function setEvent(trx: Trx, a: AuthInfo, issueId: string, type: EventType, data: Record<string, unknown> = {}) {
  await sql`insert into issue_events (company_id, issue_id, actor_user_id, actor_name, type, data) values (${a.companyId}, ${issueId}, ${a.userId}, ${a.actorName}, ${type}, ${JSON.stringify(data)}::jsonb)`.execute(trx);
}

/** An issue can be owned by any active person who may enter that site. */
export async function findOwner(trx: Trx, companyId: string, siteId: string, userId: string): Promise<{ userId: string; name: string }> {
  const m = (await sql<any>`select m.full_name from memberships m where m.company_id = ${companyId} and m.user_id = ${userId} and m.status = 'active'
    and (m.role = 'manager' or exists (select 1 from site_members sm where sm.site_id = ${siteId} and sm.user_id = m.user_id and sm.status = 'active'))`.execute(trx)).rows[0];
  if (!m) throw new AppError(422, 'invalid_owner', 'The owner must be an active person on this site');
  return { userId, name: m.full_name };
}

export const issueRoutes: ZPlugin = async (app) => {
  const { db, authn, hub, config, storage } = app.deps;
  const member = authn.guard({ company: true });
  const idParam = z.object({ id: uuid });

  const select = (where: RawBuilder<unknown>, tail: RawBuilder<unknown> = sql``) => sql<any>`
    select i.*, s.name as site_name, a.name as area_name, ${photosOf('issue_id', 'i')} as photos, ${filesOf('issue_id', 'i')} as files, ${recordingsOf('issue_id', 'i')} as recordings, count(*) over() as total
    from issues i join sites s on s.id = i.site_id left join areas a on a.id = i.area_id
    where i.removed_at is null and ${where} ${tail}`;
  const toIssue = (r: any): Issue => ({
    id: r.id, siteId: r.site_id, siteName: r.site_name, areaId: r.area_id, areaName: r.area_name, kind: r.kind, priority: r.priority, status: r.status, text: r.text,
    reporterUserId: r.reporter_user_id, reporterName: r.reporter_name, ownerUserId: r.owner_user_id, ownerName: r.owner_name, noteId: r.note_id, photos: withUrls(config, r.company_id, r.photos), files: withFileLinks(config, r.files), recordings: withLinks(config, r.company_id, r.recordings),
    outcome: r.outcome, doneNote: r.done_note, closedByName: r.closed_by_name, closedAt: r.closed_at, createdAt: r.client_created_at, updatedAt: r.updated_at,
  });
  const one = async (trx: Trx, id: string) => {
    const r = (await select(sql`i.id = ${id}`).execute(trx)).rows[0];
    if (!r) throw notFound('Issue');
    return r;
  };

  app.post('/v1/issues', {
    onRequest: member,
    schema: { tags: ['issues'], summary: 'Report an issue. Sending the same idempotencyKey again returns the first one (200, duplicate=true).', body: createIssueBody, response: { 200: createIssueResponse, 201: createIssueResponse } },
  }, async (req, reply) => {
    const a = req.auth;
    const b = req.body;
    const { row, duplicate } = await withContext(db, dbContext(a), async (trx) => {
      const ins = await sql<any>`insert into issues (company_id, site_id, area_id, kind, priority, text, reporter_user_id, reporter_name, lat, lng, idempotency_key, client_created_at)
        values (${a.companyId}, ${b.siteId}, ${b.areaId}, ${b.kind}, ${b.priority}, ${b.text}, ${a.userId}, ${a.actorName}, ${b.lat}, ${b.lng}, ${b.idempotencyKey}, ${b.clientCreatedAt})
        on conflict (company_id, reporter_user_id, idempotency_key) do nothing returning id`.execute(trx);
      if (ins.rows[0]) {
        await setEvent(trx, a, ins.rows[0].id, 'reported');
        await audit(trx, actorOf(a), 'issue.create', { targetType: 'issue', targetId: ins.rows[0].id, metadata: { kind: b.kind, priority: b.priority } });
        return { row: await one(trx, ins.rows[0].id), duplicate: false };
      }
      const first = (await select(sql`i.company_id = ${a.companyId} and i.reporter_user_id = ${a.userId} and i.idempotency_key = ${b.idempotencyKey}`).execute(trx)).rows[0];
      if (!first) throw conflict('already_removed', 'This issue was already sent and has since been removed');
      return { row: first, duplicate: true };
    });
    if (!duplicate) hub.toCompany(a.companyId!, 'supervisor', 'issue.created', { issueId: row.id, siteId: row.site_id, kind: row.kind, priority: row.priority });
    return reply.status(duplicate ? 200 : 201).send({ duplicate, issue: toIssue(row) });
  });

  app.get('/v1/issues', {
    onRequest: member,
    schema: { tags: ['issues'], summary: 'Issues you may see. Supervisors see all on their sites; others see the ones they reported or own.', querystring: issueQuery, response: { 200: issueList } },
  }, async (req) => {
    const q = req.query;
    const a = req.auth;
    const c: RawBuilder<unknown>[] = [sql`i.company_id = ${a.companyId}`];
    if (q.siteId) c.push(sql`i.site_id = ${q.siteId}`);
    if (q.status) c.push(sql`i.status = ${q.status}`);
    if (q.openOnly) c.push(sql`i.status <> 'closed'`);
    if (q.kind) c.push(sql`i.kind = ${q.kind}`);
    if (q.priority) c.push(sql`i.priority = ${q.priority}`);
    if (q.owner === 'none') c.push(sql`i.owner_user_id is null`);
    else if (q.owner) c.push(sql`i.owner_user_id = ${q.owner === 'me' ? a.userId : q.owner}`);
    if (q.q) c.push(sql`(i.text ilike ${like(q.q)} or i.owner_name ilike ${like(q.q)} or a.name ilike ${like(q.q)}
      or exists (select 1 from recordings v where v.issue_id = i.id and v.removed_at is null and v.words ilike ${like(q.q)}))`);
    // Ends with the id: issues of the same moment keep one order, so no page skips or repeats one.
    const order = {
      newest: sql`i.client_created_at desc`, oldest: sql`i.client_created_at asc`,
      priority: sql`array_position(array['urgent','high','normal','low'], i.priority), i.client_created_at asc`,
    }[q.sort];
    const rows = await withContext(db, dbContext(a), async (trx) => (await select(sql.join(c, sql` and `), sql`order by ${order}, i.id limit ${q.limit} offset ${q.offset}`).execute(trx)).rows);
    return { total: Number(rows[0]?.total ?? 0), items: rows.map(toIssue) };
  });

  app.get('/v1/issues/:id', { onRequest: member, schema: { tags: ['issues'], params: idParam, response: { 200: issueDetailSchema, 404: errorSchema } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      const r = await one(trx, req.params.id);
      const events = (await sql<any>`select id, type, actor_name, data, created_at from issue_events where issue_id = ${r.id} order by created_at`.execute(trx)).rows;
      const rep = atLeast(req.auth.role!, 'supervisor') ? (await sql<any>`select employer, phone from memberships where company_id = ${req.auth.companyId} and user_id = ${r.reporter_user_id}`.execute(trx)).rows[0] : undefined;
      return {
        ...toIssue(r), lat: r.lat, lng: r.lng, reporterEmployer: rep?.employer ?? null, reporterPhone: rep?.phone ?? null,
        events: events.map((e: any) => ({ id: e.id, type: e.type, actorName: e.actor_name, data: e.data, createdAt: e.created_at })),
      };
    }));

  /** Lock the issue, check it is still open and that this person may work on it, then apply `fn`. */
  const change = async (a: AuthInfo, id: string, who: 'supervisor' | 'ownerToo', fn: (trx: Trx, i: any) => Promise<{ event: EventType; data: Record<string, unknown>; action: AuditAction; extraUser?: string }>) => {
    const { i, extra } = await withContext(db, dbContext(a), async (trx) => {
      const seen = await one(trx, id); // 404 when not visible
      const allowed = atLeast(a.role!, 'supervisor') || (who === 'ownerToo' && seen.owner_user_id === a.userId);
      if (!allowed) throw forbidden(who === 'supervisor' ? 'A supervisor does this' : 'The owner or a supervisor does this');
      const i = (await sql<any>`select * from issues where id = ${id} for update`.execute(trx)).rows[0];
      if (i.status === 'closed') throw conflict('already_closed', 'This issue is already closed');
      const r = await fn(trx, i);
      await sql`update issues set updated_at = now(), first_action_at = coalesce(first_action_at, now()) where id = ${id}`.execute(trx);
      await setEvent(trx, a, id, r.event, r.data);
      await audit(trx, actorOf(a), r.action, { targetType: 'issue', targetId: id, metadata: r.data });
      return { i, extra: r.extraUser };
    });
    hub.toCompany(a.companyId!, 'supervisor', 'issue.updated', { issueId: id });
    for (const u of new Set([i.reporter_user_id, i.owner_user_id, extra])) if (u) hub.toUser(u, 'issue.updated', { issueId: id });
    return { ok: true as const };
  };
  const responses = { 200: okSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 422: errorSchema };

  app.post('/v1/issues/:id/owner', { onRequest: member, schema: { tags: ['issues'], summary: 'Give the issue to somebody on the site', params: idParam, body: ownerBody, response: responses } }, async (req) =>
    change(req.auth, req.params.id, 'supervisor', async (trx, i) => {
      const o = await findOwner(trx, req.auth.companyId!, i.site_id, req.body.ownerUserId);
      await sql`update issues set owner_user_id = ${o.userId}, owner_name = ${o.name} where id = ${i.id}`.execute(trx);
      return { event: 'owner', data: { ownerName: o.name }, action: 'issue.owner', extraUser: o.userId };
    }));

  app.post('/v1/issues/:id/status', { onRequest: member, schema: { tags: ['issues'], params: idParam, body: statusBody, response: responses } }, async (req) =>
    change(req.auth, req.params.id, 'ownerToo', async (trx, i) => {
      await sql`update issues set status = ${req.body.status} where id = ${i.id}`.execute(trx);
      return { event: 'status', data: { from: i.status, to: req.body.status }, action: 'issue.status' };
    }));

  app.post('/v1/issues/:id/close', { onRequest: member, schema: { tags: ['issues'], summary: 'Close with a record of what was done, in words or as a recording. The owner or a supervisor can do this.', params: idParam, body: closeBody, response: { ...responses, 400: errorSchema } } }, async (req) =>
    change(req.auth, req.params.id, 'ownerToo', async (trx, i) => {
      const b = req.body;
      if (!b.doneNote && !(await sql`select 1 from recordings where issue_id = ${i.id} and stage = 'after' and removed_at is null`.execute(trx)).rows.length) throw badRequest('say_what_was_done', 'Say or write what was done');
      await sql`update issues set status = 'closed', outcome = ${b.outcome}, done_note = ${b.doneNote}, closed_at = now(), closed_by_name = ${req.auth.actorName} where id = ${i.id}`.execute(trx);
      return { event: 'closed', data: { outcome: b.outcome }, action: 'issue.close' };
    }));

  app.post('/v1/issues/:id/comments', { onRequest: member, schema: { tags: ['issues'], summary: 'Add a comment. Anybody who can see the issue can do this.', params: idParam, body: commentBody, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    const a = req.auth;
    const i = await withContext(db, dbContext(a), async (trx) => {
      const i = await one(trx, req.params.id);
      await setEvent(trx, a, i.id, 'comment', { text: req.body.text });
      await audit(trx, actorOf(a), 'issue.comment', { targetType: 'issue', targetId: i.id });
      return i;
    });
    hub.toCompany(a.companyId!, 'supervisor', 'issue.updated', { issueId: i.id });
    for (const u of new Set([i.reporter_user_id, i.owner_user_id])) if (u) hub.toUser(u, 'issue.updated', { issueId: i.id });
    return { ok: true as const };
  });

  app.delete('/v1/issues/:id', { onRequest: authn.guard({ company: 'manager' }), schema: { tags: ['issues'], summary: 'Remove an issue made by mistake, with its photos. Site managers only.', params: idParam, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    const a = req.auth;
    const keys = await withContext(db, dbContext(a), async (trx) => {
      const i = await one(trx, req.params.id);
      const keys = [...await removePhotosOf(trx, 'issue_id', i.id), ...await removeFilesOf(trx, 'issue_id', i.id), ...await removeRecordingsOf(trx, 'issue_id', i.id)];
      await sql`update issues set removed_at = now(), removed_by = ${a.userId}, text = '', note_id = null, updated_at = now() where id = ${i.id}`.execute(trx);
      await audit(trx, actorOf(a), 'issue.remove', { targetType: 'issue', targetId: i.id });
      return keys;
    });
    for (const k of keys) await storage.deleteFile(k).catch(() => undefined);
    hub.toCompany(a.companyId!, 'supervisor', 'issue.updated', { issueId: req.params.id });
    return { ok: true as const };
  });
};
