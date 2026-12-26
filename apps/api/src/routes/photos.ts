import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { PHOTO_LIMITS, PHOTO_STAGES, atLeast, errorSchema, photoSchema, uuid } from '@barrow/shared';
import { actorOf, dbContext } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { AppError, conflict, forbidden, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { stripAndNormalise } from '../services/images.js';
import { checkQuery } from '../services/sign.js';
import { readUpload } from '../services/upload.js';
import { type ZPlugin, z } from './_zod.js';

export const photoRoutes: ZPlugin = async (app) => {
  const { db, authn, hub, storage, scanner, config } = app.deps;
  const uploaded = photoSchema.omit({ url: true });

  /** One upload path for notes and issues: scan, re-encode without location data, store, then record. */
  for (const parent of [
    { path: '/v1/notes/:id/photos', type: 'note', column: 'note_id', table: 'notes' },
    { path: '/v1/issues/:id/photos', type: 'issue', column: 'issue_id', table: 'issues' },
  ] as const) app.post(parent.path, {
    onRequest: authn.guard({ company: true }),
    schema: {
      tags: ['photos'],
      summary: `Add one photo to a ${parent.type} (multipart: clientPhotoId, then file). Up to 5 of each kind, 10 MB, JPEG, PNG or WebP. Checked for viruses; location data removed.`,
      consumes: ['multipart/form-data'],
      params: z.object({ id: uuid }),
      querystring: z.object({ stage: z.enum(PHOTO_STAGES).default('before') }),
      response: { 200: uploaded, 201: uploaded, 403: errorSchema, 404: errorSchema, 409: errorSchema, 413: errorSchema, 415: errorSchema, 422: errorSchema },
    },
  }, async (req, reply) => {
    const a = req.auth;
    const { raw, clientId: clientPhotoId } = await readUpload(req, 'clientPhotoId');
    const stage = parent.type === 'issue' ? req.query.stage : 'before';
    /** The person must see the item, and be allowed to add this kind of photo to it. */
    const allowed = async (trx: Trx, lock: boolean) => {
      const r = (await sql<any>`select * from ${sql.table(parent.table)} where id = ${req.params.id} and removed_at is null`.execute(trx)).rows[0];
      if (!r) throw notFound(parent.type === 'note' ? 'Note' : 'Issue');
      const mine = parent.type === 'note' ? r.author_user_id === a.userId
        : atLeast(a.role!, 'supervisor') || (stage === 'before' ? r.reporter_user_id === a.userId : r.owner_user_id === a.userId);
      if (!mine) throw forbidden('You cannot add a photo here');
      // One upload at a time per item, so the photo limit holds. An advisory lock works for people who may add but not edit.
      if (lock) await sql`select pg_advisory_xact_lock(hashtextextended(${`photos:${r.id}`}, 0))`.execute(trx);
    };
    // Cheap check first, so strangers cannot keep the scanner busy.
    await withContext(db, dbContext(a), (trx) => allowed(trx, false));

    const scan = await scanner.scan(raw);
    if (!scan.clean) {
      await withContext(db, dbContext(a), (trx) => audit(trx, actorOf(a), 'photo.rejected', { targetType: parent.type, targetId: req.params.id, metadata: { reason: 'malware', signature: scan.signature } }));
      throw new AppError(422, 'malware_detected', 'Upload rejected: malware detected');
    }
    const img = await stripAndNormalise(raw);

    const key = `companies/${a.companyId}/${parent.table}/${req.params.id}/${randomUUID()}.${img.ext}`;
    let stored = false;
    try {
      const out = await withContext(db, dbContext(a), async (trx) => {
        await allowed(trx, true);
        const dup = (await sql<any>`select id, stage, created_at from photos where ${sql.ref(parent.column)} = ${req.params.id} and client_photo_id = ${clientPhotoId}`.execute(trx)).rows[0];
        if (dup) return { row: dup, created: false };
        const n = Number((await sql<any>`select count(*) as n from photos where ${sql.ref(parent.column)} = ${req.params.id} and stage = ${stage} and removed_at is null`.execute(trx)).rows[0].n);
        if (n >= PHOTO_LIMITS.maxPerItem) throw conflict('photo_limit', `You can add at most ${PHOTO_LIMITS.maxPerItem} photos`);
        await storage.putFile(key, img.data, img.contentType);
        stored = true;
        const row = (await sql<any>`insert into photos (company_id, ${sql.ref(parent.column)}, stage, uploaded_by, client_photo_id, object_key, content_type, size_bytes, sha256)
          values (${a.companyId}, ${req.params.id}, ${stage}, ${a.userId}, ${clientPhotoId}, ${key}, ${img.contentType}, ${img.data.length}, ${img.sha256})
          returning id, stage, created_at`.execute(trx)).rows[0];
        await audit(trx, actorOf(a), 'photo.upload', { targetType: parent.type, targetId: req.params.id, metadata: { photoId: row.id, bytes: img.data.length } });
        return { row, created: true };
      });
      if (out.created) hub.toCompany(a.companyId!, 'supervisor', parent.type === 'note' ? 'note.changed' : 'issue.updated', parent.type === 'note' ? { noteId: req.params.id } : { issueId: req.params.id });
      return reply.status(out.created ? 201 : 200).send({ id: out.row.id, stage: out.row.stage, createdAt: out.row.created_at });
    } catch (e) {
      if (stored) await storage.deleteFile(key).catch(() => undefined);
      throw e;
    }
  });

  async function stream(reply: import('fastify').FastifyReply, key: string, contentType: string) {
    const body = await storage.getFile(key);
    return reply.header('content-type', contentType).header('cache-control', 'private, max-age=60').header('x-content-type-options', 'nosniff').send(body);
  }

  app.get('/v1/photos/:id', {
    onRequest: authn.guard({ company: true }),
    schema: { tags: ['photos'], summary: 'The image, for people who may see the note or issue it belongs to', params: z.object({ id: uuid }) },
  }, async (req, reply) => {
    const p = await withContext(db, dbContext(req.auth), async (trx) =>
      (await sql<any>`select object_key, content_type from photos where id = ${req.params.id} and removed_at is null`.execute(trx)).rows[0]);
    if (!p) throw notFound('Photo');
    return stream(reply, p.object_key, p.content_type);
  });

  app.get('/v1/photos/:id/raw', {
    schema: { tags: ['photos'], security: [], summary: 'Signed-URL fetch (no Authorization header). Signature binds photo id, company and expiry.', params: z.object({ id: uuid }), querystring: z.object({ t: uuid, exp: z.coerce.number(), sig: z.string() }) },
  }, async (req, reply) => {
    const { t, exp, sig } = req.query;
    if (exp < Date.now() / 1000 || !checkQuery(config.SIGNING_SECRET, `${req.params.id}.${t}.${exp}`, sig)) throw new AppError(403, 'invalid_signature', 'Link expired or invalid');
    const p = await withContext(db, { userId: null, companyId: t, role: 'manager' }, async (trx) =>
      (await sql<any>`select object_key, content_type from photos where id = ${req.params.id} and company_id = ${t} and removed_at is null`.execute(trx)).rows[0]);
    if (!p) throw notFound('Photo');
    return stream(reply, p.object_key, p.content_type);
  });
};
