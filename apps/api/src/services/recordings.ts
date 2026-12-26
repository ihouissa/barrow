import { randomUUID } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';
import type { Recording } from '@barrow/shared';
import type { Config } from '../config.js';
import type { Trx } from '../db.js';
import type { Hub } from './hub.js';
import { signQuery } from './sign.js';
import type { Storage } from './storage.js';

/** Signed for "voice" as well as the id, so a photo link can never open a recording. */
export const voicePayload = (id: string, companyId: string, exp: number) => `voice.${id}.${companyId}.${exp}`;
const link = (c: Config, id: string, companyId: string) => {
  const exp = Math.floor(Date.now() / 1000) + c.PHOTO_URL_TTL_SECONDS;
  return `/v1/recordings/${id}/raw?t=${companyId}&exp=${exp}&sig=${signQuery(c.SIGNING_SECRET, voicePayload(id, companyId, exp))}`;
};

/** Recordings of the row aliased `parent` as one JSON column: the problem first, then the fix. */
export const recordingsOf = (column: 'note_id' | 'issue_id', parent: string): RawBuilder<unknown> =>
  sql`coalesce((select json_agg(v.* order by v.stage desc) from recordings v where v.${sql.ref(column)} = ${sql.ref(`${parent}.id`)} and v.removed_at is null), '[]'::json)`;

export const toRecording = (c: Config, companyId: string, r: any): Recording => ({
  id: r.id, stage: r.stage, url: link(c, r.id, companyId), seconds: r.seconds, state: r.state, words: r.words, language: r.language, editedBy: r.words_edited_by, createdAt: new Date(r.created_at).toISOString(),
});
export const withLinks = (c: Config, companyId: string, rows: any[]) => rows.map((r) => toRecording(c, companyId, r));

/** Take recordings off a removed note or issue: the words go now, the files after the transaction commits. */
export async function removeRecordingsOf(trx: Trx, column: 'note_id' | 'issue_id', id: string): Promise<string[]> {
  return (await sql<{ object_key: string }>`update recordings set removed_at = now(), words = '' where ${sql.ref(column)} = ${id} and removed_at is null returning object_key`.execute(trx)).rows.map((r) => r.object_key);
}

/** Give an issue its own copy of the note's recording and words. If the words are not there yet, the copy joins the queue. */
export async function copyNoteRecording(trx: Trx, storage: Storage, companyId: string, noteId: string, issueId: string, created: string[]): Promise<void> {
  const r = (await sql<any>`select * from recordings where note_id = ${noteId} and removed_at is null`.execute(trx)).rows[0];
  if (!r) return;
  const key = `companies/${companyId}/issues/${issueId}/${randomUUID()}.mp3`;
  await storage.putFile(key, await storage.getFile(r.object_key), 'audio/mpeg');
  created.push(key);
  await sql`insert into recordings (company_id, issue_id, uploaded_by, client_recording_id, object_key, size_bytes, seconds, sha256, state, words, language, words_edited_at, words_edited_by, created_at)
    values (${companyId}, ${issueId}, ${r.uploaded_by}, ${r.client_recording_id}, ${key}, ${r.size_bytes}, ${r.seconds}, ${r.sha256}, ${r.state === 'working' ? 'waiting' : r.state}, ${r.words}, ${r.language}, ${r.words_edited_at}, ${r.words_edited_by}, ${r.created_at})`.execute(trx);
}

/** Who hears that a recording changed: the same people who can see its note or issue. Call inside a context that can read it. */
export async function audienceOf(trx: Trx, r: { note_id: string | null; issue_id: string | null; company_id: string }): Promise<(hub: Hub) => void> {
  if (r.note_id) {
    const n = (await sql<any>`select visibility, site_id from notes where id = ${r.note_id}`.execute(trx)).rows[0];
    return (hub) => hub.toCompany(r.company_id, n?.visibility === 'crew' ? 'worker' : 'subcontractor', 'note.changed', { noteId: r.note_id, siteId: n?.site_id });
  }
  const i = (await sql<any>`select reporter_user_id, owner_user_id from issues where id = ${r.issue_id}`.execute(trx)).rows[0];
  return (hub) => {
    hub.toCompany(r.company_id, 'supervisor', 'issue.updated', { issueId: r.issue_id });
    for (const u of new Set([i?.reporter_user_id, i?.owner_user_id])) if (u) hub.toUser(u, 'issue.updated', { issueId: r.issue_id });
  };
}
