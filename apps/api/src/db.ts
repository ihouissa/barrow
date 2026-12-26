import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import pg from 'pg';
import type { Role } from '@barrow/shared';

// Row types are validated at the edges (zod); queries use the untyped Kysely handle.
export type DB = any;
export type Db = Kysely<DB>;
export type Trx = Transaction<DB>;

// Return timestamps as ISO strings (never Date) so responses are stable JSON.
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
pg.types.setTypeParser(1082, (v) => v); // date stays '2026-03-14'
pg.types.setTypeParser(20, (v) => Number(v)); // int8 (counts, seq)

export function createDb(connectionString: string, max = 10): Db {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max }) }) });
}

/** The per-request security context pushed into Postgres with SET LOCAL semantics. */
export interface DbContext {
  userId: string | null;
  companyId: string | null;
  role: Role | null;
  platform?: boolean;
}

/**
 * Run `fn` in one transaction with RLS context set. set_config(..., true) is the parameterised form
 * of SET LOCAL: values vanish at COMMIT/ROLLBACK, so pooled connections never leak a company.
 */
export async function withContext<T>(db: Db, ctx: DbContext, fn: (trx: Trx) => Promise<T>): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`select
      set_config('app.user_id', ${ctx.userId ?? ''}, true),
      set_config('app.company_id', ${ctx.companyId ?? ''}, true),
      set_config('app.role', ${ctx.role ?? ''}, true),
      set_config('app.platform', ${ctx.platform ? 'on' : ''}, true)`.execute(trx);
    return fn(trx);
  });
}

export const rows = async <T>(q: { execute: (db: Trx) => Promise<{ rows: T[] }> }, trx: Trx): Promise<T[]> => (await q.execute(trx)).rows;
