import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import type { Deps } from '../deps.js';
import { withContext } from '../db.js';
import { audit } from './audit.js';

export interface ArchiveResult {
  batches: { chainKey: string; fromSeq: number; toSeq: number; rows: number; objectKey: string; retainUntil: string }[];
}

/**
 * Copy not-yet-archived audit rows to the object-lock bucket (COMPLIANCE mode). One NDJSON object per batch.
 * Scope: one company chain, or every chain (platform / scheduled job). Idempotent: resumes after the last archived seq.
 */
export async function archiveAudit(deps: Deps, scope: { companyId?: string }, actorName: string, actorUserId: string | null): Promise<ArchiveResult> {
  const { db, storage, config } = deps;
  const batches: ArchiveResult['batches'] = [];
  await withContext(db, { userId: actorUserId, companyId: null, role: null, platform: true }, async (trx) => {
    if (!(await sql<any>`select pg_try_advisory_xact_lock(hashtextextended('audit-archive', 0)) as ok`.execute(trx)).rows[0].ok) return;
    const chains = (await sql<any>`select distinct chain_key from audit_log where (${scope.companyId ?? null}::text is null or chain_key = ${scope.companyId ?? null}) order by 1`.execute(trx)).rows;
    for (const { chain_key } of chains) {
      const last = Number((await sql<any>`select coalesce(max(to_seq), 0) as s from audit_archives where chain_key = ${chain_key}`.execute(trx)).rows[0].s);
      const rows = (await sql<any>`select * from audit_log where chain_key = ${chain_key} and seq > ${last} order by seq limit 10000`.execute(trx)).rows;
      if (!rows.length) continue;
      const body = Buffer.from(rows.map((r: any) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
      const fromSeq = rows[0].seq as number;
      const toSeq = rows[rows.length - 1].seq as number;
      const retainUntil = new Date(Date.now() + config.AUDIT_RETENTION_DAYS * 86_400_000);
      const objectKey = `${config.AUDIT_ARCHIVE_PREFIX}${chain_key}/${String(fromSeq).padStart(10, '0')}-${String(toSeq).padStart(10, '0')}.ndjson`;
      await storage.putAuditArchive(objectKey, body, retainUntil);
      const companyId = chain_key === 'platform' ? null : chain_key;
      await sql`insert into audit_archives (chain_key, company_id, from_seq, to_seq, row_count, bucket, object_key, sha256, retain_until)
        values (${chain_key}, ${companyId}, ${fromSeq}, ${toSeq}, ${rows.length}, ${config.AUDIT_BUCKET}, ${objectKey}, ${createHash('sha256').update(body).digest('hex')}, ${retainUntil.toISOString()})`.execute(trx);
      await audit(trx, { userId: actorUserId, name: actorName, role: null, companyId }, 'audit.archive', { targetType: 'audit_batch', targetId: objectKey, metadata: { fromSeq, toSeq, rows: rows.length, retainUntil: retainUntil.toISOString() } });
      batches.push({ chainKey: chain_key, fromSeq, toSeq, rows: rows.length, objectKey, retainUntil: retainUntil.toISOString() });
    }
  });
  return { batches };
}

/** Start the periodic archive job. Returns a stop function. */
export function startArchiveScheduler(deps: Deps): () => void {
  const min = deps.config.AUDIT_ARCHIVE_INTERVAL_MIN;
  if (!min) return () => undefined;
  const t = setInterval(() => {
    archiveAudit(deps, {}, 'system:scheduler', null).catch((e) => deps.log.warn(`audit archive failed: ${(e as Error).message}`));
  }, min * 60_000);
  t.unref();
  return () => clearInterval(t);
}
