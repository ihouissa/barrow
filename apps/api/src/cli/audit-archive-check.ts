// Usage: pnpm --filter @barrow/api audit:archive-check
// Downloads every archived audit batch from the object-lock bucket and checks it against the database:
// sha256 matches audit_archives, seq numbers are contiguous, prev_hash links the rows, and each hash equals the live row's hash.
import { createHash } from 'node:crypto';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { sql } from 'kysely';
import { loadConfig } from '../config.js';
import { createDb } from '../db.js';

const c = loadConfig();
const db = createDb(c.DATABASE_OWNER_URL, 2);
const s3 = new S3Client({ endpoint: c.S3_ENDPOINT, region: c.S3_REGION, forcePathStyle: true, credentials: { accessKeyId: c.S3_ACCESS_KEY, secretAccessKey: c.S3_SECRET_KEY } });
const archives = (await sql<any>`select * from audit_archives order by chain_key, from_seq`.execute(db)).rows;
let bad = 0;
const lastHash = new Map<string, string>();
for (const a of archives) {
  const problems: string[] = [];
  const obj = await s3.send(new GetObjectCommand({ Bucket: a.bucket, Key: a.object_key }));
  const body = Buffer.from(await obj.Body!.transformToByteArray());
  if (createHash('sha256').update(body).digest('hex') !== a.sha256) problems.push('sha256 differs from audit_archives');
  const rows = body.toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
  if (rows.length !== a.row_count) problems.push(`row count ${rows.length} != ${a.row_count}`);
  let prev = a.from_seq === 1 ? '0'.repeat(64) : lastHash.get(a.chain_key);
  for (const [i, r] of rows.entries()) {
    if (r.seq !== a.from_seq + i) problems.push(`gap at seq ${a.from_seq + i}`);
    if (prev !== undefined && r.prev_hash !== prev) problems.push(`broken link at seq ${r.seq}`);
    prev = r.hash;
  }
  if (prev) lastHash.set(a.chain_key, prev);
  const live = (await sql<any>`select seq, hash from audit_log where chain_key = ${a.chain_key} and seq between ${a.from_seq} and ${a.to_seq}`.execute(db)).rows;
  const liveBySeq = new Map(live.map((r: any) => [Number(r.seq), r.hash]));
  for (const r of rows) if (liveBySeq.get(r.seq) !== r.hash) problems.push(`live row ${r.seq} differs from archive`);
  console.log(`${problems.length ? 'MISMATCH' : 'OK      '} ${a.object_key} rows=${rows.length}${problems.length ? ' ' + problems.join('; ') : ''}`);
  if (problems.length) bad++;
}
console.log(`${archives.length} batches checked, ${bad} with problems`);
await db.destroy();
process.exit(bad ? 1 : 0);
