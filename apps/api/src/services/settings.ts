import { sql } from 'kysely';
import { DEFAULT_SETTINGS, type Settings } from '@barrow/shared';
import type { Trx } from '../db.js';

/** Company settings with the defaults filled in. */
export async function readSettings(trx: Trx, companyId: string): Promise<Settings> {
  const s = (await sql<{ settings: Partial<Settings> }>`select settings from companies where id = ${companyId}`.execute(trx)).rows[0]?.settings ?? {};
  return { ...DEFAULT_SETTINGS, ...s };
}
