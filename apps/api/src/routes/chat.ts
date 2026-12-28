import { sql } from 'kysely';
import { ISSUE_KIND_LABELS, allWords, chatMessageSchema, chatPostBody, chatRoomBody, chatRoomSchema, chatShareBody, errorSchema, okSchema, uuid, type IssueKind } from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { conflict, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { setEvent } from './issues.js';
import { type ZPlugin, z } from './_zod.js';

const toMessage = (r: any) => ({
  id: r.id, kind: r.kind, authorUserId: r.author_user_id, authorName: r.author_name, companyId: r.company_id, companyName: r.company_name,
  body: r.removed_at ? '' : r.body, data: r.removed_at ? {} : r.data, removed: !!r.removed_at, createdAt: r.created_at,
});

/** Site chat between companies. Row-level security shows a room only to companies that joined it (docs/how-it-works.md). */
export const chatRoutes: ZPlugin = async (app) => {
  const { db, authn, hub } = app.deps;
  const member = authn.guard({ company: true });
  const manager = authn.guard({ company: 'manager' });
  const idParam = z.object({ id: uuid });

  const room = async (trx: Trx, id: string) => {
    const r = (await sql<any>`select * from chat_rooms where id = ${id}`.execute(trx)).rows[0];
    if (!r) throw notFound('Chat');
    return r;
  };
  const tellRoom = async (trx: Trx, roomId: string) => {
    const cs = (await sql<any>`select company_id from chat_participants where room_id = ${roomId} and joined`.execute(trx)).rows;
    return () => cs.forEach((c) => hub.toCompany(c.company_id, 'subcontractor', 'chat.message', { roomId }));
  };

  app.get('/v1/chat/rooms', { onRequest: member, schema: { tags: ['chat'], summary: 'Chats my company has joined', response: { 200: z.array(chatRoomSchema) } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => {
      const rooms = (await sql<any>`select r.*, (select json_build_object('authorName', m.author_name, 'body', case when m.kind = 'issue' then 'Shared an issue' else m.body end, 'at', to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
        from chat_messages m where m.room_id = r.id and m.removed_at is null order by m.created_at desc limit 1) as last from chat_rooms r order by r.name`.execute(trx)).rows;
      const parts = (await sql<any>`select p.room_id, p.company_id, p.joined, c.name from chat_participants p join app_company_names() c on c.id = p.company_id where p.room_id = any(${rooms.map((r) => r.id)}::uuid[]) order by c.name`.execute(trx)).rows;
      return rooms.map((r) => ({ id: r.id, name: r.name, siteId: r.site_id, hostCompanyId: r.host_company_id, last: r.last, companies: parts.filter((p) => p.room_id === r.id).map((p) => ({ companyId: p.company_id, name: p.name, joined: p.joined })) }));
    }));

  app.get('/v1/chat/rooms/:id/messages', {
    onRequest: member,
    schema: { tags: ['chat'], summary: 'Messages, oldest first. Pass before= to read further back.', params: idParam, querystring: z.object({ before: uuid.optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }), response: { 200: z.array(chatMessageSchema), 404: errorSchema } },
  }, async (req) => withContext(db, dbContext(req.auth), async (trx) => {
    const r = await room(trx, req.params.id);
    const before = req.query.before ?? null;
    return (await sql<any>`select * from (select * from chat_messages where room_id = ${r.id} and (${before}::uuid is null or (created_at, id) < (select created_at, id from chat_messages where id = ${before})) order by created_at desc, id desc limit ${req.query.limit}) m order by created_at, id`.execute(trx)).rows.map(toMessage);
  }));

  app.post('/v1/chat/rooms/:id/messages', { onRequest: member, schema: { tags: ['chat'], params: idParam, body: chatPostBody, response: { 201: chatMessageSchema, 404: errorSchema } } }, async (req, reply) => {
    const a = req.auth;
    const { row, tell } = await withContext(db, dbContext(a), async (trx) => {
      const r = await room(trx, req.params.id);
      const row = (await sql<any>`insert into chat_messages (room_id, company_id, author_user_id, author_name, company_name, body) values (${r.id}, ${a.companyId}, ${a.userId}, ${a.actorName}, ${a.companyName}, ${req.body.body}) returning *`.execute(trx)).rows[0];
      await audit(trx, actorOf(a), 'chat.post', { targetType: 'chat_message', targetId: row.id, metadata: { roomId: r.id } });
      return { row, tell: await tellRoom(trx, r.id) };
    });
    tell();
    return reply.status(201).send(toMessage(row));
  });

  app.post('/v1/chat/rooms/:id/share-issue', {
    onRequest: authn.guard({ company: 'supervisor' }),
    schema: { tags: ['chat'], summary: 'Show a short copy of an issue to the other companies: kind, place, words. No names, photos or recordings.', params: idParam, body: chatShareBody, response: { 201: chatMessageSchema, 404: errorSchema } },
  }, async (req, reply) => {
    const a = req.auth;
    const { row, tell } = await withContext(db, dbContext(a), async (trx) => {
      const r = await room(trx, req.params.id);
      const i = (await sql<any>`select i.*, s.name as site_name, ar.name as area_name, (select v.words from recordings v where v.issue_id = i.id and v.stage = 'before' and v.removed_at is null) as words from issues i join sites s on s.id = i.site_id left join areas ar on ar.id = i.area_id where i.id = ${req.body.issueId} and i.removed_at is null`.execute(trx)).rows[0];
      if (!i) throw notFound('Issue');
      const data = { issueId: i.id, kind: i.kind, priority: i.priority, status: i.status, siteName: i.site_name, areaName: i.area_name, text: allWords(i.text, { words: i.words ?? '' }).slice(0, 300) };
      const row = (await sql<any>`insert into chat_messages (room_id, company_id, author_user_id, author_name, company_name, kind, body, data)
        values (${r.id}, ${a.companyId}, ${a.userId}, ${a.actorName}, ${a.companyName}, 'issue', ${req.body.note || ISSUE_KIND_LABELS[i.kind as IssueKind]}, ${JSON.stringify(data)}::jsonb) returning *`.execute(trx)).rows[0];
      await setEvent(trx, a, i.id, 'shared', { roomName: r.name });
      await audit(trx, actorOf(a), 'issue.shared', { targetType: 'issue', targetId: i.id, metadata: { roomId: r.id, room: r.name } });
      return { row, tell: await tellRoom(trx, r.id) };
    });
    tell();
    return reply.status(201).send(toMessage(row));
  });

  app.delete('/v1/chat/messages/:id', { onRequest: member, schema: { tags: ['chat'], summary: 'Take a message down: the writer, a manager of their company, or a manager of the company that runs the site', params: idParam, response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    const tell = await withContext(db, dbContext(req.auth), async (trx) => {
      const r = (await sql<any>`update chat_messages set removed_at = now(), removed_by = ${req.auth.userId}, body = '', data = '{}' where id = ${req.params.id} and removed_at is null returning room_id`.execute(trx)).rows[0];
      if (!r) throw notFound('Message');
      await audit(trx, actorOf(req.auth), 'chat.remove', { targetType: 'chat_message', targetId: req.params.id });
      return tellRoom(trx, r.room_id);
    });
    tell();
    return { ok: true as const };
  });

  // ---------- setting up ----------
  app.get('/v1/companies', { onRequest: manager, schema: { tags: ['chat'], summary: 'Company names, to invite to a chat', response: { 200: z.array(z.object({ id: uuid, name: z.string(), type: z.string() })) } } }, async (req) =>
    (await sql<{ id: string; name: string; type: string }>`select * from app_company_names() where id <> ${req.auth.companyId}`.execute(db)).rows);

  app.post('/v1/chat/rooms', { onRequest: manager, schema: { tags: ['chat'], summary: 'Start a chat for one of my sites and invite companies. Each of them must join before it sees anything.', body: chatRoomBody, response: { 201: z.object({ id: uuid }), 404: errorSchema, 422: errorSchema } } }, async (req, reply) => {
    const a = req.auth;
    const b = req.body;
    const others = [...new Set(b.companyIds)].filter((c) => c !== a.companyId);
    const id = await withContext(db, dbContext(a), async (trx) => {
      if (!(await sql`select 1 from sites where id = ${b.siteId}`.execute(trx)).rows.length) throw notFound('Site');
      const known = (await sql<any>`select id from app_company_names() where id = any(${others}::uuid[])`.execute(trx)).rows.length;
      if (known !== others.length || !others.length) throw conflict('unknown_company', 'Choose at least one other company');
      const { id } = (await sql<any>`select gen_random_uuid() as id`.execute(trx)).rows[0]; // the new room is not visible until this company is in it
      await sql`insert into chat_rooms (id, host_company_id, site_id, name) values (${id}, ${a.companyId}, ${b.siteId}, ${b.name})`.execute(trx);
      await sql`insert into chat_participants (room_id, company_id, joined, joined_at) values (${id}, ${a.companyId}, true, now())`.execute(trx);
      for (const c of others) await sql`insert into chat_participants (room_id, company_id) values (${id}, ${c})`.execute(trx);
      await audit(trx, actorOf(a), 'chat.room_create', { targetType: 'chat_room', targetId: id, metadata: { name: b.name, invited: others.length } });
      return id as string;
    });
    for (const c of others) hub.toCompany(c, 'manager', 'chat.invited', { roomId: id });
    return reply.status(201).send({ id });
  });

  app.get('/v1/chat/invitations', { onRequest: manager, schema: { tags: ['chat'], summary: 'Chats my company is in or invited to', response: { 200: z.array(z.object({ roomId: uuid, name: z.string(), siteName: z.string(), hostName: z.string(), joined: z.boolean(), isHost: z.boolean() })) } } }, async (req) =>
    withContext(db, dbContext(req.auth), async (trx) => (await sql<any>`select * from app_chat_invitations()`.execute(trx)).rows.map((r) => ({ roomId: r.room_id, name: r.name, siteName: r.site_name, hostName: r.host_name, joined: r.joined, isHost: r.is_host }))));
  app.put('/v1/chat/rooms/:id/joined', { onRequest: manager, schema: { tags: ['chat'], summary: 'Join or leave a chat for my whole company. Leaving ends access at once.', params: idParam, body: z.object({ joined: z.boolean() }), response: { 200: okSchema, 404: errorSchema } } }, async (req) => {
    await withContext(db, dbContext(req.auth), async (trx) => {
      const r = await sql`update chat_participants set joined = ${req.body.joined}, joined_at = ${req.body.joined ? new Date().toISOString() : null} where room_id = ${req.params.id} and company_id = ${req.auth.companyId} returning room_id`.execute(trx);
      if (!r.rows.length) throw notFound('Invitation');
      await audit(trx, actorOf(req.auth), 'chat.join_changed', { targetType: 'chat_room', targetId: req.params.id, metadata: { joined: req.body.joined } });
    });
    return { ok: true as const };
  });
};
