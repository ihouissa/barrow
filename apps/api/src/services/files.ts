import { createHash, randomUUID } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';
import type { Evidence } from '@barrow/shared';
import type { Config } from '../config.js';
import type { Trx } from '../db.js';
import { AppError } from '../errors.js';
import { signQuery } from './sign.js';
import type { Storage } from './storage.js';
import { normaliseVideo, videoContainer } from './video.js';

const OFFICE = [['word/', 'docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'], ['xl/', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']] as const;
/** What a document is, by its content. The name and type sent by the phone are ignored. */
function documentType(b: Buffer): { ext: string; type: string } | null {
  if (b.toString('latin1', 0, 5) === '%PDF-') return { ext: 'pdf', type: 'application/pdf' };
  // Word and Excel files are zip files with known names inside. Files with macros name them, and are refused.
  if (b.length > 4 && b.readUInt32LE(0) === 0x04034b50 && b.includes('[Content_Types].xml') && !b.includes('vbaProject.bin')) for (const [dir, ext, type] of OFFICE) if (b.includes(dir)) return { ext, type };
  return null;
}
/** A name that is safe to show and to save under, with the ending that fits the content. */
export function cleanName(raw: string | undefined, ext: string, fallback: string): string {
  const base = (raw ?? '').split(/[\\/]/).pop()!.replace(/\.[^.]*$/, '').replace(/[\p{C}"<>|:*?]/gu, '').trim().slice(0, 100).trim();
  return `${base || fallback}.${ext}`;
}

export interface CleanFile { kind: 'video' | 'document'; name: string; ext: string; type: string; data: Buffer; poster: Buffer | null; seconds: number | null; sha256: string }
export async function cleanFile(raw: Buffer, name: string | undefined): Promise<CleanFile> {
  if (videoContainer(raw)) {
    const v = await normaliseVideo(raw);
    return { kind: 'video', name: cleanName(name, 'mp4', 'Video'), ext: 'mp4', type: 'video/mp4', ...v };
  }
  const d = documentType(raw);
  if (!d) throw new AppError(415, 'unsupported_file_type', 'Only videos, PDF, Word and Excel files are accepted');
  return { kind: 'document', name: cleanName(name, d.ext, 'Document'), ext: d.ext, type: d.type, data: raw, poster: null, seconds: null, sha256: createHash('sha256').update(raw).digest('hex') };
}

/** Longer than a photo link: a video asks for its next part while it plays. */
const TTL = 3600;
/** Signed for "file" as well as the id, so a link to a photo or recording can never open one. */
export const filePayload = (id: string, companyId: string, exp: number) => `file.${id}.${companyId}.${exp}`;

export const filesOf = (column: 'note_id' | 'issue_id', parent: string): RawBuilder<unknown> =>
  sql`coalesce((select json_agg(f.* order by f.created_at) from files f where f.${sql.ref(column)} = ${sql.ref(`${parent}.id`)} and f.removed_at is null), '[]'::json)`;
export const toEvidence = (c: Config, r: any): Evidence => {
  const exp = Math.floor(Date.now() / 1000) + TTL;
  const q = `?t=${r.company_id}&exp=${exp}&sig=${signQuery(c.SIGNING_SECRET, filePayload(r.id, r.company_id, exp))}`;
  return { id: r.id, kind: r.kind, name: r.name, bytes: r.size_bytes, seconds: r.seconds, url: `/v1/files/${r.id}/raw${q}`, posterUrl: r.poster_key ? `/v1/files/${r.id}/poster${q}` : null, createdAt: new Date(r.created_at).toISOString() };
};
export const withFileLinks = (c: Config, rows: any[]) => rows.map((r) => toEvidence(c, r));

/** Hide the files of a removed note or issue. Returns what to delete after the transaction commits. */
export async function removeFilesOf(trx: Trx, column: 'note_id' | 'issue_id', id: string): Promise<string[]> {
  return (await sql<any>`update files set removed_at = now() where ${sql.ref(column)} = ${id} and removed_at is null returning object_key, poster_key`.execute(trx)).rows.flatMap((r) => [r.object_key, r.poster_key].filter(Boolean));
}

/** Give an issue its own copies, so removing the note never breaks the issue. */
export async function copyNoteFiles(trx: Trx, storage: Storage, companyId: string, noteId: string, issueId: string, created: string[]): Promise<void> {
  const copy = async (key: string) => { const to = `companies/${companyId}/issues/${issueId}/${randomUUID()}.${key.split('.').pop()}`; await storage.copyFile(key, to); created.push(to); return to; };
  for (const f of (await sql<any>`select * from files where note_id = ${noteId} and removed_at is null order by created_at`.execute(trx)).rows) {
    await sql`insert into files (company_id, issue_id, kind, name, uploaded_by, client_file_id, object_key, poster_key, content_type, size_bytes, seconds, sha256, created_at)
      values (${companyId}, ${issueId}, ${f.kind}, ${f.name}, ${f.uploaded_by}, ${f.client_file_id}, ${await copy(f.object_key)}, ${f.poster_key ? await copy(f.poster_key) : null}, ${f.content_type}, ${f.size_bytes}, ${f.seconds}, ${f.sha256}, ${f.created_at})`.execute(trx);
  }
}
