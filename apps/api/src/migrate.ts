import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { createDb } from './db.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '../migrations');

/** Apply pending SQL migrations in filename order, each in its own transaction. Runs as the owner role. */
export async function migrate(ownerUrl: string, log: (m: string) => void = console.log): Promise<string[]> {
  const db = createDb(ownerUrl, 2);
  const applied: string[] = [];
  try {
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`.execute(db);
    const done = new Set((await sql<{ name: string }>`select name from schema_migrations`.execute(db)).rows.map((r) => r.name));
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(file)) continue;
      await db.transaction().execute(async (trx) => {
        await sql.raw(readFileSync(join(dir, file), 'utf8')).execute(trx);
        await sql`insert into schema_migrations (name) values (${file})`.execute(trx);
      });
      applied.push(file);
      log(`applied ${file}`);
    }
    if (!applied.length) log('migrations up to date');
  } finally {
    await db.destroy();
  }
  return applied;
}
