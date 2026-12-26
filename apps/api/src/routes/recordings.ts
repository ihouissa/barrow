import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { PHOTO_STAGES, atLeast, editWordsBody, errorSchema, recordingSchema, uuid } from '@barrow/shared';
import { actorOf, dbContext, type AuthInfo } from '../auth.js';
import { withContext, type Trx } from '../db.js';
import { AppError, conflict, forbidden, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { normaliseAudio } from '../services/audio.js';
import { audienceOf, toRecording, voicePayload } from '../services/recordings.js';
import { checkQuery } from '../services/sign.js';
import { readUpload } from '../services/upload.js';
import { type ZPlugin, z } from './_zod.js';

/** Voice notes: upload, listen, correct the words. The rules follow photos: whoever sees the note or issue can listen. */
export const recordingRoutes: ZPlugin = async (app) => {
  const { db, authn, hub, storage, scanner, config } = app.deps;
  const member = authn.guard({ company: true });
  const idParam = z.object({ id: uuid });
  const errors = { 400: errorSchema, 403: errorSchema, 404: errorSchema, 409: errorSchema, 413: errorSchema, 415: errorSchema, 422: errorSchema };

  for (const parent of [
    { path: '/v1/notes/:id/recording', type: 'note', column: 'note_id', table: 'notes' },
    { path: '/v1/issues/:id/recording', type: 'issue', column: 'issue_id', table: 'issues' },
  ] as const) app.post(parent.path, {
    onRequest: member,
    schema: {
      tags: ['recordings'], consumes: ['multipart/form-data'], params: idParam, querystring: z.object({ stage: z.enum(PHOTO_STAGES).default('before') }),
      summary: `Add the recording of a ${parent.type} (multipart: clientRecordingId, then file). Webm, mp4, ogg, wav or mp3, 3 minutes, 10 MB. The words follow later.`,
      response: { 200: recordingSchema, 201: recordingSchema, ...errors },
    },
  }, async (req, reply) => {
    const a = req.auth;
    const { raw, clientId } = await readUpload(req, 'clientRecordingId');
    const stage = parent.type === 'issue' ? req.query.stage : 'before';
    const allowed = async (trx: Trx) => {
      const r = (await sql<any>`select * from ${sql.table(parent.table)} where id = ${req.params.id} and removed_at is null`.execute(trx)).rows[0];
      if (!r) throw notFound(parent.type === 'note' ? 'Note' : 'Issue');
      const mine = parent.type === 'note' ? r.author_user_id === a.userId : atLeast(a.role!, 'supervisor') || (stage === 'before' ? r.reporter_user_id === a.userId : r.owner_user_id === a.userId);
      if (!mine) throw forbidden('You cannot add a recording here');
      const old = (await sql<any>`select * from recordings where ${sql.ref(parent.column)} = ${r.id} and stage = ${stage} and removed_at is null`.execute(trx)).rows[0];
      if (old && old.client_recording_id !== clientId) throw conflict('has_recording', 'There is already a recording here');
      return old;
    };
    // Cheap checks first, so strangers and repeats cannot keep the scanner and converter busy.
    const sent = await withContext(db, dbContext(a), allowed);
    if (sent) return reply.status(200).send(toRecording(config, a.companyId!, sent));

    const scan = await scanner.scan(raw);
    if (!scan.clean) {
      await withContext(db, dbContext(a), (trx) => audit(trx, actorOf(a), 'voice.rejected', { targetType: parent.type, targetId: req.params.id, metadata: { reason: 'malware', signature: scan.signature } }));
      throw new AppError(422, 'malware_detected', 'Upload rejected: malware detected');
    }
    const clean = await normaliseAudio(raw);
    const key = `companies/${a.companyId}/${parent.table}/${req.params.id}/${randomUUID()}.mp3`;
    let stored = false;
    try {
      const out = await withContext(db, dbContext(a), async (trx) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${`recording:${req.params.id}`}, 0))`.execute(trx);
        const old = await allowed(trx);
        if (old) return { row: old, made: false, tell: null };
        await storage.putFile(key, clean.data, 'audio/mpeg');
        stored = true;
        const row = (await sql<any>`insert into recordings (company_id, ${sql.ref(parent.column)}, stage, uploaded_by, client_recording_id, object_key, size_bytes, seconds, sha256)
          values (${a.companyId}, ${req.params.id}, ${stage}, ${a.userId}, ${clientId}, ${key}, ${clean.data.length}, ${clean.seconds}, ${clean.sha256}) returning *`.execute(trx)).rows[0];
        await audit(trx, actorOf(a), 'voice.upload', { targetType: parent.type, targetId: req.params.id, metadata: { recordingId: row.id, seconds: clean.seconds } });
        return { row, made: true, tell: await audienceOf(trx, row) };
      });
      out.tell?.(hub);
      app.deps.wakeSpeech();
      return reply.status(out.made ? 201 : 200).send(toRecording(config, a.companyId!, out.row));
    } catch (e) {
      if (stored) await storage.deleteFile(key).catch(() => undefined);
      throw e;
    }
  });

  const find = async (trx: Trx, id: string) => {
    const r = (await sql<any>`select * from recordings where id = ${id} and removed_at is null`.execute(trx)).rows[0];
    if (!r) throw notFound('Recording');
    return r;
  };
  app.get('/v1/recordings/:id', { onRequest: member, schema: { tags: ['recordings'], summary: 'One recording with a fresh link', params: idParam, response: { 200: recordingSchema, 404: errorSchema } } }, async (req) =>
    toRecording(config, req.auth.companyId!, await withContext(db, dbContext(req.auth), (trx) => find(trx, req.params.id))));

  /** The person who spoke, or a supervisor, may change the words. The sound never changes. */
  const change = (a: AuthInfo, id: string, fn: (trx: Trx, r: any) => Promise<void>) => withContext(db, dbContext(a), async (trx) => {
    const r = await find(trx, id);
    if (r.uploaded_by !== a.userId && !atLeast(a.role!, 'supervisor')) throw forbidden('Only the person who spoke or a supervisor can change the words');
    await fn(trx, r);
    const row = await find(trx, id);
    return { row, tell: await audienceOf(trx, row) };
  });
  app.patch('/v1/recordings/:id', { onRequest: member, schema: { tags: ['recordings'], summary: 'Correct the words. They are then marked with your name.', params: idParam, body: editWordsBody, response: { 200: recordingSchema, ...errors } } }, async (req) => {
    const a = req.auth;
    const { row, tell } = await change(a, req.params.id, async (trx, r) => {
      await sql`update recordings set words = ${req.body.words}, words_edited_at = now(), words_edited_by = ${a.actorName} where id = ${r.id}`.execute(trx);
      await audit(trx, actorOf(a), 'voice.edit', { targetType: r.note_id ? 'note' : 'issue', targetId: r.note_id ?? r.issue_id, metadata: { recordingId: r.id } });
    });
    tell(hub);
    return toRecording(config, a.companyId!, row);
  });
  app.post('/v1/recordings/:id/retry', { onRequest: member, schema: { tags: ['recordings'], summary: 'Try to write down a recording again', params: idParam, response: { 200: recordingSchema, ...errors } } }, async (req) => {
    const a = req.auth;
    const { row, tell } = await change(a, req.params.id, async (trx, r) => {
      if (!['failed', 'silent'].includes(r.state)) throw conflict('not_failed', 'This recording is not waiting for another try');
      await sql`update recordings set state = 'waiting', attempts = 0, next_try_at = now(), error = null where id = ${r.id}`.execute(trx);
      await audit(trx, actorOf(a), 'voice.retry', { targetType: r.note_id ? 'note' : 'issue', targetId: r.note_id ?? r.issue_id });
    });
    tell(hub);
    app.deps.wakeSpeech();
    return toRecording(config, a.companyId!, row);
  });

  app.get('/v1/recordings/:id/raw', {
    schema: { tags: ['recordings'], security: [], summary: 'The sound, by signed link. Answers range requests, which Safari needs to play and to jump.', params: idParam, querystring: z.object({ t: uuid, exp: z.coerce.number(), sig: z.string() }) },
  }, async (req, reply) => {
    const { t, exp, sig } = req.query;
    if (exp < Date.now() / 1000 || !checkQuery(config.SIGNING_SECRET, voicePayload(req.params.id, t, exp), sig)) throw new AppError(403, 'invalid_signature', 'Link expired or invalid');
    const r = await withContext(db, { userId: null, companyId: t, role: 'manager' }, (trx) => find(trx, req.params.id));
    const body = await storage.getFile(r.object_key);
    reply.header('content-type', 'audio/mpeg').header('accept-ranges', 'bytes').header('cache-control', 'private, max-age=600').header('x-content-type-options', 'nosniff');
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (!m || (!m[1] && !m[2])) return reply.send(body);
    const start = m[1] ? Number(m[1]) : Math.max(0, body.length - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
    if (start > end || start >= body.length) return reply.status(416).header('content-range', `bytes */${body.length}`).send();
    return reply.status(206).header('content-range', `bytes ${start}-${end}/${body.length}`).send(body.subarray(start, end + 1));
  });
};
