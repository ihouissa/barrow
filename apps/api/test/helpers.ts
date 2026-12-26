import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import sharp from 'sharp';
import { buildApp } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { createDeps, type Overrides } from '../src/container.js';
import type { Deps } from '../src/deps.js';
import { seedData } from '../src/seed.js';

export const OWNER_URL = `postgres://barrow_owner:${process.env.DB_OWNER_PASSWORD || 'barrow_owner_dev'}@127.0.0.1:6732`;
export const APP_URL = `postgres://barrow_app:${process.env.DB_APP_PASSWORD || 'barrow_app_dev'}@127.0.0.1:6732`;
const company = (slug: string) => seedData.companies.find((c) => c.slug === slug)!.id;
export const BUILDER = company('brackenhope');
export const SPARKS = company('ohmfield');
export const SCAFF = company('tallgate');
export interface Person { id: string; email: string; name: string }
const person = (short: string): Person => seedData.users.find((u) => u.email === `${short}@barrow.test`)!;
export const P = {
  platform: person('platform'), manager: person('manager'), supervisor: person('supervisor'), worker: person('worker'), omar: person('omar'), grace: person('grace'), mei: person('mei'),
  electrician: person('electrician'), leo: person('leo'), scaffolder: person('scaffolder'), ana: person('ana'), pending: person('pending'),
};
/** Test tokens are `test|sub|email|name`. Real Keycloak tokens are covered by keycloak.test.ts. */
export const tokenFor = (u: Person) => `test|${u.id}|${u.email}|${u.name}`;
export const someone = (name = 'New Person'): Person => ({ id: randomUUID(), email: `${randomBytes(4).toString('hex')}@new.test`, name });

export interface Reply { status: number; json: any; body: string; headers: Record<string, any>; raw: Buffer }
export interface TestApp {
  db: string;
  app: FastifyInstance;
  deps: Deps;
  close(): Promise<void>;
  /** Call as a person. `company` is needed for people in more than one company. */
  as(who: Person, method: string, url: string, body?: unknown, company?: string): Promise<Reply>;
  upload(who: Person, url: string, file: Buffer<ArrayBufferLike>, o?: { name?: string; type?: string; fields?: Record<string, string>; company?: string }): Promise<Reply>;
  owner<T extends pg.QueryResultRow = any>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Run SQL as the runtime role, inside a security context. Rolled back afterwards. */
  withContext<T>(ctx: { company?: string; user?: string; role?: string; platform?: boolean }, fn: (c: pg.Client) => Promise<T>): Promise<T>;
  site(name: string): Promise<string>;
}

async function copyDatabase(label: string): Promise<string> {
  const template = process.env.BARROW_TEST_TEMPLATE!;
  const name = `${template}_${label}${randomBytes(2).toString('hex')}`;
  const c = new pg.Client({ connectionString: `${OWNER_URL}/postgres` });
  await c.connect();
  try {
    for (let i = 0; ; i++) {
      try { await c.query(`create database "${name}" template "${template}"`); return name; } catch (e) {
        if (i >= 20) throw e; // another file is copying the template right now
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  } finally { await c.end(); }
}

export async function makeApp(label: string, env: Partial<Record<keyof Config, string>> = {}, over: Overrides = {}): Promise<TestApp> {
  const db = await copyDatabase(label);
  const config = loadConfig({ ...process.env, NODE_ENV: 'test', DATABASE_URL: `${APP_URL}/${db}`, DATABASE_OWNER_URL: `${OWNER_URL}/${db}`, KEYCLOAK_ADMIN_SYNC: 'false', AUDIT_RETENTION_DAYS: '1', AUDIT_ARCHIVE_PREFIX: `${db}/`, ...env });
  const deps = createDeps(config, {
    verifyToken: async (t) => {
      const [p, sub, email, name] = t.split('|');
      if (p !== 'test' || !sub) throw new Error('bad token');
      return { sub, email, name, azp: 'barrow-dev-direct' };
    },
    transcriber: { transcribe: async () => ({ words: 'words from the computer', language: 'en' }) },
    ...over,
  });
  await deps.storage.ensureBuckets().catch((e: Error) => { if (!/already/i.test(e.name + e.message)) throw e; });
  const app = await buildApp(deps);
  await app.ready();
  const own = new pg.Pool({ connectionString: `${OWNER_URL}/${db}`, max: 2 });
  const reply = (res: { statusCode: number; body: string; headers: any; rawPayload: Buffer }): Reply => {
    let json: any = null;
    try { json = JSON.parse(res.body); } catch { /* a file */ }
    return { status: res.statusCode, json, body: res.body, headers: res.headers, raw: res.rawPayload };
  };
  const auth = (who: Person, companyId?: string) => ({ authorization: `Bearer ${tokenFor(who)}`, ...(companyId ? { 'x-company-id': companyId } : {}) });
  const t: TestApp = {
    db, app, deps,
    async close() { await app.close(); await deps.db.destroy(); await own.end(); },
    async as(who, method, url, body, companyId) { return reply(await app.inject({ method: method as 'GET', url, headers: auth(who, companyId), payload: body as object | undefined })); },
    async upload(who, url, file, o = {}) {
      const m = multipart(file, o.name, o.type, o.fields);
      return reply(await app.inject({ method: 'POST', url, headers: { ...auth(who, o.company), ...m.headers }, payload: m.payload }));
    },
    async owner(sql, params) { return (await own.query(sql, params)).rows as any; },
    async withContext(ctx, fn) {
      const c = new pg.Client({ connectionString: `${APP_URL}/${db}` });
      await c.connect();
      try {
        await c.query('begin');
        await c.query(`select set_config('app.company_id', $1, true), set_config('app.user_id', $2, true), set_config('app.role', $3, true), set_config('app.platform', $4, true)`, [ctx.company ?? '', ctx.user ?? '', ctx.role ?? '', ctx.platform ? 'on' : '']);
        const out = await fn(c);
        await c.query('rollback');
        return out;
      } finally { await c.end(); }
    },
    async site(name) { return (await own.query(`select id from sites where name like $1`, [`${name}%`])).rows[0].id; },
  };
  return t;
}

export function multipart(file: Buffer<ArrayBufferLike>, filename = 'photo.jpg', type = 'image/jpeg', fields: Record<string, string> = {}) {
  const b = `----test${randomUUID()}`;
  const parts: Buffer[] = Object.entries(fields).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`), file, Buffer.from(`\r\n--${b}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}
/** Real sound made on the spot: a tone, in any container a phone might use. */
export const sound = (seconds: number, args: string[] = ['-c:a', 'libopus', '-f', 'webm']) =>
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=300:duration=${seconds}`, ...args, 'pipe:1'], { maxBuffer: 1 << 26 });
export const png = () => sharp({ create: { width: 20, height: 20, channels: 3, background: '#335544' } }).png().toBuffer();

export const noteBody = (siteId: string, over: Record<string, unknown> = {}) => ({ idempotencyKey: randomUUID(), clientCreatedAt: new Date().toISOString(), siteId, noteDate: '2026-03-14', text: 'Test note: formwork is ready.', ...over });
export const issueBody = (siteId: string, over: Record<string, unknown> = {}) => ({ idempotencyKey: randomUUID(), clientCreatedAt: new Date().toISOString(), siteId, kind: 'hazard', text: 'Test issue: loose board.', ...over });
export const newsBody = (siteId: string | null, over: Record<string, unknown> = {}) => ({ siteId, kind: 'general', title: `Test news ${randomBytes(4).toString('hex')}`, body: 'Something is happening.', ...over });
export const mailSearch = async (query: string): Promise<any[]> => ((await (await fetch(`http://127.0.0.1:6726/api/v1/search?query=${encodeURIComponent(query)}&limit=100`)).json()) as any).messages ?? [];
