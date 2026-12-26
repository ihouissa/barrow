import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILDER, P, SCAFF, SPARKS, makeApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => { t = await makeApp('iso'); });
afterAll(() => t.close());
/** Chat is the one place where companies share rows, and only after joining (chat.test.ts). */
const SHARED = ['chat_participants', 'chat_messages'];

describe('company isolation in the database', () => {
  it('the runtime role owns nothing and cannot bypass the rules', async () => {
    await t.withContext({}, async (c) => {
      expect((await c.query(`select rolbypassrls, rolsuper, rolcreatedb, rolcreaterole from pg_roles where rolname = current_user`)).rows[0]).toEqual({ rolbypassrls: false, rolsuper: false, rolcreatedb: false, rolcreaterole: false });
      expect((await c.query(`select 1 from pg_tables where schemaname = 'public' and tableowner = current_user`)).rowCount).toBe(0);
    });
  });
  it('every table has row-level security, switched on and forced', async () => {
    const r = await t.owner(`select relname, relrowsecurity and relforcerowsecurity as on from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> 'schema_migrations'`);
    expect(r.length).toBe(22);
    expect(r.filter((x) => !x.on)).toEqual([]);
  });
  it('a manager sees ZERO rows of the other companies in every table, and does see their own', async () => {
    const tables = (await t.owner(`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'company_id'`)).map((r) => r.table_name as string);
    expect(tables.length).toBeGreaterThan(14);
    for (const [self, who] of [[BUILDER, P.manager], [SPARKS, P.electrician], [SCAFF, P.scaffolder]] as const) await t.withContext({ company: self, user: who.id, role: 'manager' }, async (c) => {
      for (const table of tables) {
        // A person may always see their own memberships and site access, in any company.
        const own = ['memberships', 'site_members', 'news_recipients'].includes(table) ? `and user_id <> '${who.id}'` : '';
        if (!SHARED.includes(table)) expect((await c.query(`select 1 from ${table} where company_id <> $1 ${own}`, [self])).rowCount, `${table} seen by ${who.name}`).toBe(0);
        if (['sites', 'areas', 'notes', 'issues', 'issue_events', 'memberships', 'news', 'news_recipients', 'news_templates', 'audit_log'].includes(table)) expect((await c.query(`select 1 from ${table} where company_id = $1`, [self])).rowCount, `${table} own`).toBeGreaterThan(0);
      }
      expect((await c.query('select id from companies')).rows).toEqual([{ id: self }]);
    });
  });
  it('without a company nothing is visible', async () => {
    await t.withContext({}, async (c) => { for (const table of ['companies', 'users', 'sites', 'notes', 'issues', 'photos', 'files', 'news', 'chat_rooms', 'chat_messages', 'audit_log']) expect((await c.query(`select 1 from ${table}`)).rowCount, table).toBe(0); });
  });
  it('writing into another company fails, or touches nothing', async () => {
    const as = { company: BUILDER, user: P.manager.id, role: 'manager' };
    await expect(t.withContext(as, (c) => c.query(`insert into news_templates (company_id, name, kind, title, body) values ($1, 'x', 'general', 'x', 'x')`, [SPARKS]))).rejects.toThrow(/row-level security/);
    await expect(t.withContext(as, (c) => c.query(`insert into sites (company_id, name) values ($1, 'x')`, [SPARKS]))).rejects.toThrow(/row-level security/);
    await t.withContext(as, async (c) => { for (const q of [`update issues set text = 'x'`, `update sites set name = 'x'`, `update news set title = 'x'`, `update memberships set role = 'worker'`]) expect((await c.query(`${q} where company_id = $1`, [SPARKS])).rowCount, q).toBe(0); });
  });
  it('a site cannot be paired with another company, even by the owner role', async () => {
    const wiring = await t.site('Harbour Lane wiring');
    await expect(t.owner(`insert into areas (company_id, site_id, name) values ($1, $2, 'x')`, [BUILDER, wiring])).rejects.toThrow(/foreign key/);
  });
  it('a company sees only its own people', async () => {
    await t.withContext({ company: SCAFF, user: P.ana.id, role: 'worker' }, async (c) => expect((await c.query('select email from users order by email')).rows.map((r) => r.email)).toEqual([P.ana.email, P.scaffolder.email]));
  });
});
