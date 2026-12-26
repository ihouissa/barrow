// Usage: pnpm photos:gc            (dry run: lists orphans)
//        pnpm photos:gc --apply    (deletes them)
// An orphan is an object in the photos bucket with no row in photos, recordings or files (rows of removed ones keep their object_key
// until deleted, so only objects with NO row at all are touched). Objects younger than --min-age-minutes (default 30) are kept:
// an upload stores the object a moment before its row is committed.
import { DeleteObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { sql } from 'kysely';
import { loadConfig } from '../config.js';
import { createDb } from '../db.js';

const apply = process.argv.includes('--apply');
const ageArg = process.argv.find((a) => a.startsWith('--min-age-minutes='));
const minAgeMs = (ageArg ? Number(ageArg.split('=')[1]) : 30) * 60_000;
const c = loadConfig();
const db = createDb(c.DATABASE_OWNER_URL, 2);
const s3 = new S3Client({ endpoint: c.S3_ENDPOINT, region: c.S3_REGION, forcePathStyle: true, credentials: { accessKeyId: c.S3_ACCESS_KEY, secretAccessKey: c.S3_SECRET_KEY } });

const known = new Set((await sql<{ object_key: string }>`select object_key from photos union all select object_key from recordings union all select object_key from files union all select poster_key from files where poster_key is not null`.execute(db)).rows.map((r) => r.object_key));
let token: string | undefined;
let seen = 0, kept = 0, tooNew = 0, bytes = 0;
const orphans: { key: string; size: number }[] = [];
do {
  const page = await s3.send(new ListObjectsV2Command({ Bucket: c.PHOTOS_BUCKET, ContinuationToken: token }));
  for (const o of page.Contents ?? []) {
    seen++;
    if (known.has(o.Key!)) kept++;
    else if (Date.now() - (o.LastModified?.getTime() ?? 0) < minAgeMs) tooNew++;
    else { orphans.push({ key: o.Key!, size: o.Size ?? 0 }); bytes += o.Size ?? 0; }
  }
  token = page.NextContinuationToken;
} while (token);

for (const o of orphans) {
  console.log(`${apply ? 'DELETE ' : 'orphan '} ${o.key} (${o.size} bytes)`);
  if (apply) await s3.send(new DeleteObjectCommand({ Bucket: c.PHOTOS_BUCKET, Key: o.key }));
}
console.log(`${c.PHOTOS_BUCKET}: ${seen} objects, ${kept} referenced, ${tooNew} too new to judge, ${orphans.length} orphans (${bytes} bytes) ${apply ? 'deleted' : '- dry run, pass --apply to delete'}`);
await db.destroy();
