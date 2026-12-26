import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { migrate } from '../src/migrate.js';
import { seed } from '../src/seed.js';

const OWNER = `postgres://barrow_owner:${process.env.DB_OWNER_PASSWORD || 'barrow_owner_dev'}@127.0.0.1:6732`;
/** Databases this suite makes: barrow_test_<unix seconds>_<random>[_<file>]. The working database `barrow` never matches. */
const OURS = /^barrow_test_(\d{9,11})_[0-9a-f]{6}(_[a-z0-9]+)?$/;

/** Builds one migrated and seeded template. Each test file copies it (helpers.ts). Everything is dropped at the end. */
export default async function setup() {
  const template = `barrow_test_${Math.floor(Date.now() / 1000)}_${randomBytes(3).toString('hex')}`;
  process.env.BARROW_TEST_TEMPLATE = template;
  const admin = new pg.Client({ connectionString: `${OWNER}/postgres` });
  await admin.connect();
  const drop = async (match: (name: string, at: number) => boolean) => {
    for (const { datname } of (await admin.query<{ datname: string }>(`select datname from pg_database where datname like 'barrow\\_test\\_%'`)).rows) {
      const m = OURS.exec(datname);
      if (m && match(datname, Number(m[1]))) await admin.query(`drop database if exists "${datname}" with (force)`);
    }
  };
  await drop((_, at) => Date.now() / 1000 - at > 3 * 3600); // left behind by a run that crashed hours ago
  await admin.query(`create database "${template}"`);
  await migrate(`${OWNER}/${template}`, () => undefined);
  await seed(`${OWNER}/${template}`, () => undefined);
  return async () => {
    await drop((name) => name.startsWith(template));
    await admin.end();
  };
}
