// Usage: pnpm --filter @barrow/api audit:verify   (verifies every audit hash chain as the owner role)
import { sql } from 'kysely';
import { loadConfig } from '../config.js';
import { createDb } from '../db.js';

const db = createDb(loadConfig().DATABASE_OWNER_URL, 2);
const chains = (await sql<{ chain_key: string }>`select distinct chain_key from audit_log order by 1`.execute(db)).rows;
let bad = 0;
for (const { chain_key } of chains) {
  // Run in platform context so the verify function accepts any chain.
  const r = await db.transaction().execute(async (trx) => {
    await sql`select set_config('app.platform', 'on', true)`.execute(trx);
    return (await sql<{ ok: boolean; rows_checked: number; broken_at: number | null }>`select * from audit_verify(${chain_key})`.execute(trx)).rows[0]!;
  });
  console.log(`${r.ok ? 'OK    ' : 'BROKEN'} chain=${chain_key} rows=${r.rows_checked}${r.ok ? '' : ` broken_at_seq=${r.broken_at}`}`);
  if (!r.ok) bad++;
}
await db.destroy();
process.exit(bad ? 1 : 0);
