import { zipSync, strToU8 } from 'fflate';
import { sql } from 'kysely';
import type { Deps } from './../deps.js';
import { withContext } from '../db.js';

/**
 * Full company export as a zip of JSON files plus the photos, videos, documents and recordings.
 * Runs with an elevated read context; every query filters on the explicit company id.
 * Site chat is included only where this company is the author.
 */
export async function buildCompanyExport(deps: Deps, companyId: string, requestedBy: string | null): Promise<{ zip: Uint8Array; counts: Record<string, number> }> {
  const { db, storage } = deps;
  const files: Record<string, Uint8Array> = {};
  const counts: Record<string, number> = {};
  await withContext(db, { userId: requestedBy, companyId, role: 'manager', platform: true }, async (trx) => {
    const put = (name: string, rows: unknown[]) => {
      files[`${name}.json`] = strToU8(JSON.stringify(rows, null, 2));
      counts[name] = rows.length;
    };
    put('company', (await sql<any>`select id, slug, name, type, settings, created_at from companies where id = ${companyId}`.execute(trx)).rows);
    put('members', (await sql<any>`select m.*, u.email from memberships m join users u on u.id = m.user_id where m.company_id = ${companyId}`.execute(trx)).rows);
    for (const t of ['sites', 'areas', 'site_members', 'notes', 'issues', 'issue_events', 'recordings', 'files', 'news', 'news_templates', 'news_recipients', 'notification_log', 'chat_participants', 'chat_messages']) {
      put(t, (await sql<any>`select * from ${sql.table(t)} where company_id = ${companyId}`.execute(trx)).rows);
    }
    const photos = (await sql<any>`select * from photos where company_id = ${companyId} and removed_at is null`.execute(trx)).rows;
    put('photos', photos);
    for (const p of photos) files[`photos/${p.id}-${p.object_key.split('/').pop()}`] = new Uint8Array(await storage.getFile(p.object_key));
    for (const r of (await sql<any>`select id, object_key from recordings where company_id = ${companyId} and removed_at is null`.execute(trx)).rows) files[`recordings/${r.id}.mp3`] = new Uint8Array(await storage.getFile(r.object_key));
    for (const f of (await sql<any>`select id, name, object_key from files where company_id = ${companyId} and removed_at is null`.execute(trx)).rows) files[`files/${f.id}-${f.name}`] = new Uint8Array(await storage.getFile(f.object_key));
    put('audit_log', (await sql<any>`select * from audit_log where company_id = ${companyId} order by seq`.execute(trx)).rows);
  });
  files['manifest.json'] = strToU8(JSON.stringify({ format: 'barrow-company-export/1', companyId, exportedAt: new Date().toISOString(), counts }, null, 2));
  return { zip: zipSync(files, { level: 6 }), counts };
}
