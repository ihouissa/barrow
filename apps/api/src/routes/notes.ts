import { randomUUID } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';
import { atLeast, can, createNoteBody, createNoteResponse, editNoteBody, errorSchema, noteList, noteQuery, noteSchema, noteToIssueBody, notesFileBody, okSchema, uuid, type Note } from '@barrow/shared';
import { actorOf, dbContext, type AuthInfo } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { conflict, forbidden, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { copyNoteFiles, filesOf, removeFilesOf, withFileLinks } from '../services/files.js';
import { buildNotesFile, notesForFile } from '../services/notesFile.js';
import { copyNotePhotos, photosOf, removePhotosOf } from '../services/photos.js';
import { copyNoteRecording, recordingsOf, removeRecordingsOf, withLinks } from '../services/recordings.js';
import { withUrls } from '../services/signedUrl.js';
import { findOwner, setEvent } from './issues.js';
import { type ZPlugin, z } from './_zod.js';

/** Search text with the wildcard characters made harmless. */
export const like = (q: string) => `%${q.replace(/[%_\\]/g, '\\$&')}%`;

export const noteRoutes: ZPlugin = async (app) => {
  const { db, authn, hub, config, storage } = app.deps;
  const member = authn.guard({ company: true });
  const idParam = z.object({ id: uuid });

  const select = (where: RawBuilder<unknown>, tail: RawBuilder<unknown> = sql``) => sql<any>`
    select n.*, s.name as site_name, a.name as area_name, ${photosOf('note_id', 'n')} as photos, ${filesOf('note_id', 'n')} as files, ${recordingsOf('note_id', 'n')} as recordings, count(*) over() as total,
      (select i.id from issues i where i.note_id = n.id and i.removed_at is null) as issue_id
    from notes n join sites s on s.id = n.site_id left join areas a on a.id = n.area_id
    where n.removed_at is null and ${where} ${tail}`;
  const toNote = (r: any): Note => ({
    id: r.id, siteId: r.site_id, siteName: r.site_name, areaId: r.area_id, areaName: r.area_name, noteDate: r.note_date, text: r.text, visibility: r.visibility,
    authorUserId: r.author_user_id, authorName: r.author_name, authorEmployer: r.author_employer, lat: r.lat, lng: r.lng, photos: withUrls(config, r.company_id, r.photos), files: withFileLinks(config, r.files), recording: withLinks(config, r.company_id, r.recordings)[0] ?? null,
    issueId: r.issue_id, editedAt: r.edited_at, createdAt: r.client_created_at,
  });
  const one = async (trx: Trx, id: string) => {
    const r = (await select(sql`n.id = ${id}`).execute(trx)).rows[0];
    if (!r) throw notFound('Note');
    return r;
  };
  const announce = (a: AuthInfo, event: string, n: { id: string; site_id: string; visibility: string }) =>
    hub.toCompany(a.companyId!, n.visibility === 'crew' ? 'worker' : 'subcontractor', event, { noteId: n.id, siteId: n.site_id });

  app.post('/v1/notes', {
    onRequest: member,
    schema: { tags: ['notes'], summary: 'Add a note. Sending the same idempotencyKey again returns the first note (200, duplicate=true).', body: createNoteBody, response: { 200: createNoteResponse, 201: createNoteResponse } },
  }, async (req, reply) => {
    const a = req.auth;
    const b = req.body;
    if (b.visibility === 'crew' && !can(a.role!, 'note.crewOnly')) throw forbidden('Subcontractors cannot write crew-only notes');
    const { row, duplicate } = await withContext(db, dbContext(a), async (trx) => {
      const ins = await sql<any>`insert into notes (company_id, site_id, area_id, author_user_id, author_name, author_employer, text, note_date, visibility, lat, lng, idempotency_key, client_created_at)
        values (${a.companyId}, ${b.siteId}, ${b.areaId}, ${a.userId}, ${a.actorName}, ${a.employer}, ${b.text}, ${b.noteDate}, ${b.visibility}, ${b.lat}, ${b.lng}, ${b.idempotencyKey}, ${b.clientCreatedAt})
        on conflict (company_id, author_user_id, idempotency_key) do nothing returning id`.execute(trx);
      if (ins.rows[0]) {
        await audit(trx, actorOf(a), 'note.create', { targetType: 'note', targetId: ins.rows[0].id, metadata: { siteId: b.siteId } });
        return { row: await one(trx, ins.rows[0].id), duplicate: false };
      }
      const first = (await select(sql`n.company_id = ${a.companyId} and n.author_user_id = ${a.userId} and n.idempotency_key = ${b.idempotencyKey}`).execute(trx)).rows[0];
      if (!first) throw conflict('already_removed', 'This note was already sent and has since been removed');
      return { row: first, duplicate: true };
    });
    if (!duplicate) announce(a, 'note.created', row);
    return reply.status(duplicate ? 200 : 201).send({ duplicate, note: toNote(row) });
  });

  app.get('/v1/notes', {
    onRequest: member,
    schema: { tags: ['notes'], summary: 'Find notes by site, area, person, words or date. Newest day first.', querystring: noteQuery, response: { 200: noteList } },
  }, async (req) => {
    const q = req.query;
    const a = req.auth;
    const c: RawBuilder<unknown>[] = [sql`n.company_id = ${a.companyId}`];
    if (q.siteId) c.push(sql`n.site_id = ${q.siteId}`);
    if (q.areaId) c.push(sql`n.area_id = ${q.areaId}`);
    if (q.authorId) c.push(sql`n.author_user_id = ${q.authorId === 'me' ? a.userId : q.authorId}`);
    if (q.q) c.push(sql`(n.text ilike ${like(q.q)} or n.author_name ilike ${like(q.q)} or a.name ilike ${like(q.q)}
      or exists (select 1 from recordings v where v.note_id = n.id and v.removed_at is null and v.words ilike ${like(q.q)}))`);
    if (q.from) c.push(sql`n.note_date >= ${q.from}`);
    if (q.to) c.push(sql`n.note_date <= ${q.to}`);
    if (q.hasPhotos) c.push(sql`exists (select 1 from photos p where p.note_id = n.id and p.removed_at is null)`);
    const rows = await withContext(db, dbContext(a), async (trx) =>
      (await select(sql.join(c, sql` and `), sql`order by n.note_date desc, n.client_created_at desc limit ${q.limit} offset ${q.offset}`).execute(trx)).rows);
    return { total: Number(rows[0]?.total ?? 0), items: rows.map(toNote) };
  });

  app.get('/v1/notes/:id', { onRequest: member, schema: { tags: ['notes'], params: idParam, response: { 200: noteSchema, 404: errorSchema } } }, async (req) =>
    toNote(await withContext(db, dbContext(req.auth), (trx) => one(trx, req.params.id))));

  app.patch('/v1/notes/:id', {
    onRequest: member,
    schema: { tags: ['notes'], summary: 'Change your own note. It is then marked as edited.', params: idParam, body: editNoteBody, response: { 200: noteSchema, 403: errorSchema, 404: errorSchema } },
  }, async (req) => {
    const a = req.auth;
    const b = req.body;
    if (b.visibility === 'crew' && !can(a.role!, 'note.crewOnly')) throw forbidden('Subcontractors cannot write crew-only notes');
    const row = await withContext(db, dbContext(a), async (trx) => {
      const n = await one(trx, req.params.id);
      if (n.author_user_id !== a.userId) throw forbidden('Only the person who wrote a note can change it');
      const text = b.text ?? n.text;
      if (!text && !n.photos.length && !n.files.length && !n.recordings.length) throw conflict('empty_note', 'A note needs words, a photo or a recording');
      await sql`update notes set text = ${text}, area_id = ${b.areaId === undefined ? n.area_id : b.areaId}, note_date = ${b.noteDate ?? n.note_date}, visibility = ${b.visibility ?? n.visibility}, edited_at = now() where id = ${n.id}`.execute(trx);
      await audit(trx, actorOf(a), 'note.edit', { targetType: 'note', targetId: n.id, metadata: { changed: Object.keys(b) } });
      return one(trx, n.id);
    });
    announce(a, 'note.changed', row);
    return toNote(row);
  });

  app.delete('/v1/notes/:id', {
    onRequest: member,
    schema: { tags: ['notes'], summary: 'Remove a note with its photos, files and recording. The writer or a site manager can do this.', params: idParam, response: { 200: okSchema, 403: errorSchema, 404: errorSchema } },
  }, async (req) => {
    const a = req.auth;
    const { row, keys } = await withContext(db, dbContext(a), async (trx) => {
      const n = await one(trx, req.params.id);
      if (n.author_user_id !== a.userId && a.role !== 'manager') throw forbidden('Only the writer or a site manager can remove a note');
      const keys = [...await removePhotosOf(trx, 'note_id', n.id), ...await removeFilesOf(trx, 'note_id', n.id), ...await removeRecordingsOf(trx, 'note_id', n.id)];
      await sql`update notes set removed_at = now(), removed_by = ${a.userId}, text = '' where id = ${n.id}`.execute(trx);
      await audit(trx, actorOf(a), 'note.remove', { targetType: 'note', targetId: n.id });
      return { row: n, keys };
    });
    for (const k of keys) await storage.deleteFile(k).catch(() => undefined);
    announce(a, 'note.changed', row);
    return { ok: true as const };
  });

  app.post('/v1/notes/file', {
    onRequest: member,
    schema: {
      tags: ['notes'], summary: 'Save notes with their photos as one file, for another app such as Sitehand. Your own notes, or any note for a supervisor. Each note gets a line in the change log. No position, videos or documents; the sound only when asked.',
      body: notesFileBody, response: { 200: z.string(), 403: errorSchema, 404: errorSchema, 409: errorSchema, 413: errorSchema },
    },
  }, async (req, reply) => {
    const a = req.auth;
    const { noteIds, withSound } = req.body;
    const read = async (trx: Trx) => {
      const notes = await notesForFile(trx, a.companyId!, noteIds);
      if (notes.length !== noteIds.length) throw notFound('Note');
      if (!can(a.role!, 'note.saveAnyAsFile') && notes.some((n) => n.author_user_id !== a.userId)) throw forbidden('You can save your own notes. A supervisor can save the notes of everybody.');
      return notes;
    };
    const file = await buildNotesFile(storage, await withContext(db, dbContext(a), read), withSound);
    // Making the file takes time. Look again, so a note that was removed or hidden meanwhile does not go out, and log it before it goes.
    await withContext(db, dbContext(a), async (trx) => {
      for (const n of await read(trx)) await audit(trx, actorOf(a), 'note.to_file', { targetType: 'note', targetId: n.id, metadata: { photos: n.photos.length, sound: withSound && !!n.recording, crewOnly: n.visibility === 'crew', notesInFile: noteIds.length } });
    });
    return reply.header('content-type', 'application/json; charset=utf-8').header('content-disposition', 'attachment; filename="barrow-notes.json"').header('cache-control', 'no-store').send(file);
  });

  app.post('/v1/notes/:id/issue', {
    onRequest: member,
    schema: { tags: ['notes'], summary: 'Turn a note into an issue. The text, area, photos, files and recording come along. The writer or a supervisor can do this, once per note.', params: idParam, body: noteToIssueBody, response: { 201: z.object({ issueId: uuid }), 403: errorSchema, 404: errorSchema, 409: errorSchema, 422: errorSchema } },
  }, async (req, reply) => {
    const a = req.auth;
    const b = req.body;
    const copies: string[] = [];
    try {
      const out = await withContext(db, dbContext(a), async (trx) => {
        const n = await one(trx, req.params.id);
        const manage = atLeast(a.role!, 'supervisor');
        if (!manage && n.author_user_id !== a.userId) throw forbidden('Only the writer or a supervisor can turn a note into an issue');
        if (b.ownerUserId && !manage) throw forbidden('A supervisor chooses who owns an issue');
        const owner = b.ownerUserId ? await findOwner(trx, a.companyId!, n.site_id, b.ownerUserId) : null;
        const ins = await sql<any>`insert into issues (company_id, site_id, area_id, note_id, kind, priority, text, reporter_user_id, reporter_name, owner_user_id, owner_name, lat, lng, idempotency_key, client_created_at, first_action_at)
          values (${a.companyId}, ${n.site_id}, ${n.area_id}, ${n.id}, ${b.kind}, ${b.priority}, ${n.text || (n.recordings.length ? '' : 'See the photos and files.')}, ${n.author_user_id}, ${n.author_name}, ${owner?.userId ?? null}, ${owner?.name ?? null},
            ${n.lat}, ${n.lng}, ${randomUUID()}, now(), ${owner ? new Date().toISOString() : null})
          on conflict (note_id) do nothing returning id`.execute(trx);
        const id = ins.rows[0]?.id as string | undefined;
        if (!id) throw conflict('already_issue', 'This note is already an issue');
        await copyNotePhotos(trx, storage, a.companyId!, n.id, id, copies);
        await copyNoteFiles(trx, storage, a.companyId!, n.id, id, copies);
        await copyNoteRecording(trx, storage, a.companyId!, n.id, id, copies);
        await setEvent(trx, a, id, 'from_note', { noteId: n.id });
        if (owner) await setEvent(trx, a, id, 'owner', { ownerName: owner.name });
        await audit(trx, actorOf(a), 'note.to_issue', { targetType: 'issue', targetId: id, metadata: { noteId: n.id, kind: b.kind, priority: b.priority } });
        return { id, n, owner };
      });
      app.deps.wakeSpeech();
      hub.toCompany(a.companyId!, 'supervisor', 'issue.created', { issueId: out.id, siteId: out.n.site_id, kind: b.kind, priority: b.priority });
      for (const u of new Set([out.owner?.userId, out.n.author_user_id])) if (u) hub.toUser(u, 'issue.updated', { issueId: out.id });
      announce(a, 'note.changed', out.n);
      return reply.status(201).send({ issueId: out.id });
    } catch (e) {
      for (const k of copies) await storage.deleteFile(k).catch(() => undefined);
      throw e;
    }
  });
};
