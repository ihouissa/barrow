import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { FILE_LIMITS, errorSchema, evidenceSchema, uuid } from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { AppError, conflict, forbidden, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { cleanFile, filePayload, toEvidence } from '../services/files.js';
import { checkQuery } from '../services/sign.js';
import { readUpload } from '../services/upload.js';
import { type ZPlugin, z } from './_zod.js';

/** Videos and documents on a note. The rules follow photos: the writer adds them, and whoever sees the note sees them. */
export const fileRoutes: ZPlugin = async (app) => {
  const { db, authn, hub, storage, scanner, config } = app.deps;
  const idParam = z.object({ id: uuid });
  const errors = { 400: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 413: errorSchema, 415: errorSchema, 422: errorSchema };

  app.post('/v1/notes/:id/files', {
    onRequest: authn.guard({ company: true }),
    schema: {
      tags: ['files'], consumes: ['multipart/form-data'], params: idParam, response: { 200: evidenceSchema, 201: evidenceSchema, ...errors },
      summary: `Add a video or a document to a note, at any time (multipart: clientFileId, then file). Up to ${FILE_LIMITS.maxPerItem}, ${FILE_LIMITS.maxBytes / 1024 / 1024} MB each. Videos of ${FILE_LIMITS.maxVideoSeconds / 60} minutes; PDF, Word and Excel. Checked for viruses; location data is taken out of videos.`,
    },
  }, async (req, reply) => {
    const a = req.auth;
    /** Returns the row when this very file is already here. */
    const allowed = async (trx: Trx, clientId: string | null) => {
      const n = (await sql<any>`select * from notes where id = ${req.params.id} and removed_at is null`.execute(trx)).rows[0];
      if (!n) throw notFound('Note');
      if (n.author_user_id !== a.userId) throw forbidden('Only the person who wrote a note can add to it');
      const have = (await sql<any>`select * from files where note_id = ${n.id} and removed_at is null`.execute(trx)).rows;
      const same = have.find((f) => f.client_file_id === clientId);
      if (!same && have.length >= FILE_LIMITS.maxPerItem) throw conflict('file_limit', `You can add at most ${FILE_LIMITS.maxPerItem} files`);
      return { n, same };
    };
    // Before the big file is read at all, so strangers cannot fill the memory or keep the scanner busy.
    await withContext(db, dbContext(a), (trx) => allowed(trx, null)).catch((e) => {
      if ((e as AppError).code === 'file_limit') return; // it may be a repeat of one that is here: decided below
      req.raw.resume(); // let the rest of the upload run out, or the phone sees a broken connection in place of this answer
      throw e;
    });
    const { raw, clientId, name } = await readUpload(req, 'clientFileId', FILE_LIMITS.maxBytes);
    const sent = await withContext(db, dbContext(a), (trx) => allowed(trx, clientId));
    if (sent.same) return reply.status(200).send(toEvidence(config, sent.same));

    const scan = await scanner.scan(raw);
    if (!scan.clean) {
      await withContext(db, dbContext(a), (trx) => audit(trx, actorOf(a), 'file.rejected', { targetType: 'note', targetId: req.params.id, metadata: { reason: 'malware', signature: scan.signature } }));
      throw new AppError(422, 'malware_detected', 'Upload rejected: malware detected');
    }
    const f = await cleanFile(raw, name);

    const base = `companies/${a.companyId}/notes/${req.params.id}/${randomUUID()}`;
    const key = `${base}.${f.ext}`;
    const posterKey = f.poster ? `${base}.poster.jpg` : null;
    const stored: string[] = [];
    try {
      const out = await withContext(db, dbContext(a), async (trx) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${`files:${req.params.id}`}, 0))`.execute(trx);
        const { n, same } = await allowed(trx, clientId);
        if (same) return { row: same, n, made: false };
        stored.push(key);
        await storage.putFile(key, f.data, f.type);
        if (posterKey) { stored.push(posterKey); await storage.putFile(posterKey, f.poster!, 'image/jpeg'); }
        const row = (await sql<any>`insert into files (company_id, note_id, kind, name, uploaded_by, client_file_id, object_key, poster_key, content_type, size_bytes, seconds, sha256)
          values (${a.companyId}, ${n.id}, ${f.kind}, ${f.name}, ${a.userId}, ${clientId}, ${key}, ${posterKey}, ${f.type}, ${f.data.length}, ${f.seconds}, ${f.sha256}) returning *`.execute(trx)).rows[0];
        await audit(trx, actorOf(a), 'file.upload', { targetType: 'note', targetId: n.id, metadata: { fileId: row.id, name: f.name, kind: f.kind, bytes: f.data.length } });
        return { row, n, made: true };
      });
      if (out.made) hub.toCompany(a.companyId!, out.n.visibility === 'crew' ? 'worker' : 'subcontractor', 'note.changed', { noteId: out.n.id, siteId: out.n.site_id });
      return reply.status(out.made ? 201 : 200).send(toEvidence(config, out.row));
    } catch (e) {
      for (const k of stored) await storage.deleteFile(k).catch(() => undefined);
      throw e;
    }
  });

  const signed = { params: idParam, querystring: z.object({ t: uuid, exp: z.coerce.number(), sig: z.string() }), tags: ['files'], security: [] };
  const find = async (id: string, { t, exp, sig }: { t: string; exp: number; sig: string }) => {
    if (exp < Date.now() / 1000 || !checkQuery(config.SIGNING_SECRET, filePayload(id, t, exp), sig)) throw new AppError(403, 'invalid_signature', 'Link expired or invalid');
    const f = await withContext(db, { userId: null, companyId: t, role: 'manager' }, async (trx) => (await sql<any>`select * from files where id = ${id} and removed_at is null`.execute(trx)).rows[0]);
    if (!f) throw notFound('File');
    return f;
  };

  app.get('/v1/files/:id/raw', { schema: { ...signed, summary: 'The video or document, by signed link. Videos answer range requests, so they play while they load. Documents always download.' } }, async (req, reply) => {
    const f = await find(req.params.id, req.query);
    const size = f.size_bytes as number;
    reply.header('content-type', f.content_type).header('accept-ranges', 'bytes').header('cache-control', 'private, max-age=600').header('x-content-type-options', 'nosniff').header('content-security-policy', "sandbox; default-src 'none'")
      .header('content-disposition', `${f.kind === 'video' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`);
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (!m || (!m[1] && !m[2])) return reply.header('content-length', size).send(await storage.openFile(f.object_key));
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return reply.status(416).header('content-range', `bytes */${size}`).send();
    return reply.status(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', end - start + 1).send(await storage.openFile(f.object_key, { start, end }));
  });

  app.get('/v1/files/:id/poster', { schema: { ...signed, summary: 'A still picture from a video, by the same signed link' } }, async (req, reply) => {
    const f = await find(req.params.id, req.query);
    if (!f.poster_key) throw notFound('Picture');
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=600').header('x-content-type-options', 'nosniff').send(await storage.getFile(f.poster_key));
  });
};
