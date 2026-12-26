import { randomUUID } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';
import type { Trx } from '../db.js';
import type { Storage } from './storage.js';

/** Photos of the row aliased `parent` as one JSON column, oldest first. */
export const photosOf = (column: 'note_id' | 'issue_id', parent: string): RawBuilder<unknown> =>
  sql`coalesce((select json_agg(json_build_object('id', p.id, 'stage', p.stage, 'createdAt', p.created_at) order by p.created_at)
    from photos p where p.${sql.ref(column)} = ${sql.ref(`${parent}.id`)} and p.removed_at is null), '[]'::json)`;

/** Hide the photos of a removed note or issue. Returns the stored files to delete after the transaction commits. */
export async function removePhotosOf(trx: Trx, column: 'note_id' | 'issue_id', id: string): Promise<string[]> {
  return (await sql<{ object_key: string }>`update photos set removed_at = now() where ${sql.ref(column)} = ${id} and removed_at is null returning object_key`.execute(trx)).rows.map((r) => r.object_key);
}

/** Give an issue its own copies of a note's photos, so removing one never breaks the other. Returns the new files, for clean-up if the transaction fails. */
export async function copyNotePhotos(trx: Trx, storage: Storage, companyId: string, noteId: string, issueId: string, created: string[]): Promise<void> {
  const rows = (await sql<any>`select * from photos where note_id = ${noteId} and removed_at is null order by created_at`.execute(trx)).rows;
  for (const p of rows) {
    const key = `companies/${companyId}/issues/${issueId}/${randomUUID()}.${String(p.object_key).split('.').pop()}`;
    await storage.putFile(key, await storage.getFile(p.object_key), p.content_type);
    created.push(key);
    await sql`insert into photos (company_id, issue_id, stage, uploaded_by, client_photo_id, object_key, content_type, size_bytes, sha256, created_at)
      values (${companyId}, ${issueId}, 'before', ${p.uploaded_by}, ${p.client_photo_id}, ${key}, ${p.content_type}, ${p.size_bytes}, ${p.sha256}, ${p.created_at})`.execute(trx);
  }
}
