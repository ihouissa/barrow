// The attacker is a real, active site manager of another company with no link to the victim (the builder).
// Everything they can send through the API must fail to read or change the victim's data.
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signToken } from '../src/services/sign.js';
import { BUILDER, P, issueBody, makeApp, newsBody, noteBody, png, someone, sound, tokenFor, type Person, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string; let base = '';
let EVIL = ''; let evilSite = '';
const bad = { manager: someone('Bad Manager'), supervisor: someone('Bad Supervisor'), worker: someone('Bad Worker'), sub: someone('Bad Sub') };
const V: Record<string, string> = {};

async function join(company: string, u: Person, role: string, site?: string) {
  await t.owner(`insert into users (id, keycloak_sub, email, display_name) values ($1::uuid, $1::text, $2, $3)`, [u.id, u.email, u.name]);
  await t.owner(`insert into memberships (company_id, user_id, role, status, full_name, phone) values ($1, $2, $3, 'active', $4, '020 0')`, [company, u.id, role, u.name]);
  if (site) await t.owner(`insert into site_members (site_id, company_id, user_id, status) values ($1, $2, $3, 'active')`, [site, company, u.id]);
}
const digest = async () => {
  const out: Record<string, string> = {};
  for (const table of ['sites', 'areas', 'site_members', 'notes', 'issues', 'issue_events', 'photos', 'files', 'recordings', 'news', 'news_recipients', 'news_templates', 'memberships', 'chat_messages', 'chat_participants', 'notification_log', 'audit_log'])
    out[table] = (await t.owner(`select count(*) || ':' || coalesce(md5(string_agg(x::text, '' order by x::text)), '') as h from ${table} x where company_id = $1`, [BUILDER]))[0].h;
  out.company = (await t.owner(`select md5(c::text) as h from companies c where id = $1`, [BUILDER]))[0].h;
  return out;
};

beforeAll(async () => {
  t = await makeApp('attack');
  harbour = await t.site('Harbour Lane Apartments');
  EVIL = (await t.owner(`insert into companies (slug, name, type) values ('evil', 'Evil Ltd', 'main_contractor') returning id`))[0].id;
  evilSite = (await t.owner(`insert into sites (company_id, name) values ($1, 'Evil site') returning id`, [EVIL]))[0].id;
  for (const [role, u] of [['manager', bad.manager], ['supervisor', bad.supervisor], ['worker', bad.worker], ['subcontractor', bad.sub]] as const) await join(EVIL, u, role, evilSite);
  V.note = (await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: 'VICTIM-NOTE' }))).json.note.id;
  V.photo = (await t.upload(P.worker, `/v1/notes/${V.note}/photos`, await png())).json.id;
  V.recording = (await t.upload(P.worker, `/v1/notes/${V.note}/recording`, sound(1))).json.id;
  await t.owner(`update recordings set words = 'VICTIM-WORDS', state = 'failed' where id = $1`, [V.recording]);
  V.issue = (await t.as(P.worker, 'POST', '/v1/issues', issueBody(harbour, { text: 'VICTIM-ISSUE' }))).json.issue.id;
  V.news = (await t.as(P.manager, 'POST', '/v1/news', newsBody(harbour, { title: 'VICTIM-NEWS' }))).json.id;
  V.template = (await t.owner(`select id from news_templates where company_id = $1 limit 1`, [BUILDER]))[0].id;
  V.member = (await t.owner(`select id from memberships where company_id = $1 and user_id = $2`, [BUILDER, P.worker.id]))[0].id;
  V.area = (await t.owner(`select id from areas where site_id = $1 limit 1`, [harbour]))[0].id;
  V.room = (await t.owner('select id from chat_rooms'))[0].id;
  V.message = (await t.owner(`select id from chat_messages where company_id = $1 limit 1`, [BUILDER]))[0].id;
  await t.app.listen({ host: '127.0.0.1', port: 0 });
  base = `http://127.0.0.1:${(t.app.server.address() as AddressInfo).port}`;
});
afterAll(async () => { t.app.server.closeAllConnections(); await t.close(); });
const routes = () => Object.entries((t.app.swagger() as any).paths as Record<string, Record<string, any>>).flatMap(([path, ops]) => Object.keys(ops).map((method) => ({ path, method: method.toUpperCase() })));

describe('using ids of another company', () => {
  it('EVERY route with an id refuses, and the victim\'s data stays byte for byte the same', async () => {
    const id = (path: string) => {
      const hit = ([['/notes/', V.note], ['/issues/', V.issue], ['news-templates', V.template], ['/news/', V.news], ['/photos/', V.photo], ['/recordings/', V.recording], ['/sites/', harbour], ['/areas/', V.area], ['/rooms/', V.room], ['/messages/', V.message], ['/members/', V.member], ['/platform/companies/', BUILDER]] as const).find(([k]) => path.includes(k));
      if (!hit && !path.includes('join-requests')) throw new Error(`new route ${path}: add a victim id for it here`);
      return hit?.[1] ?? '';
    };
    const body = { text: 'pwn', words: 'pwn', body: 'pwn', kind: 'general', title: 'pwn', name: 'pwn', status: 'active', role: 'manager', ownerUserId: bad.worker.id, outcome: 'fixed', doneNote: 'pwn', issueId: V.issue, joined: true, confirmName: 'Brackenhope Construction', email: bad.manager.email };
    const fit = (path: string) => ({
      ...body,
      ...(path.endsWith('/issue') ? { kind: 'defect' } : {}), ...(path.includes('/issues/') && path.endsWith('/status') ? { status: 'in_progress' } : {}),
    });
    const before = await digest();
    let tried = 0;
    for (const { path, method } of routes()) {
      if (!path.includes('{') || path.endsWith('/photos') || path.endsWith('/recording') || path.endsWith('/files') || path.endsWith('/poster') || path.endsWith('/raw')) continue; // uploads and signed links: photos.test.ts
      const url = path.replace('{siteId}', harbour).replace('{userId}', P.pending.id).replace('{id}', id(path));
      const res = await t.as(bad.manager, method, url, ['GET', 'DELETE'].includes(method) && !path.includes('platform') ? undefined : fit(path), EVIL);
      expect([403, 404], `${method} ${path} -> ${res.status} ${res.body.slice(0, 120)}`).toContain(res.status);
      expect(res.body).not.toMatch(/VICTIM/);
      tried++;
    }
    expect(tried).toBeGreaterThanOrEqual(35);
    for (const p of [`/v1/notes/${V.note}/photos`, `/v1/issues/${V.issue}/photos`]) expect((await t.upload(bad.manager, p, await png(), { company: EVIL })).status).toBe(404);
    for (const p of [`/v1/notes/${V.note}/recording`, `/v1/issues/${V.issue}/recording`]) expect((await t.upload(bad.manager, p, sound(1), { company: EVIL })).status).toBe(404);
    expect(await digest()).toEqual(before);
  });
  it('the company header, query and body cannot switch company', async () => {
    for (const url of ['/v1/notes', '/v1/issues', '/v1/news', '/v1/console/news', '/v1/admin/members', '/v1/chat/rooms']) expect((await t.as(bad.manager, 'GET', url, undefined, BUILDER)).status, url).toBe(403);
    for (const h of ["'; drop table companies;--", '00000000-0000-0000-0000-000000000000', 'x'.repeat(5000), `${BUILDER}, ${EVIL}`]) {
      expect((await t.app.inject({ method: 'GET', url: '/v1/notes', headers: { authorization: `Bearer ${tokenFor(bad.manager)}`, 'x-company-id': h } })).statusCode, h.slice(0, 20)).toBe(403);
    }
    expect((await t.as(bad.manager, 'GET', `/v1/notes?companyId=${BUILDER}&siteId=${harbour}`)).json.total).toBe(0);
    const r = await t.as(bad.worker, 'POST', '/v1/notes', { ...noteBody(evilSite), companyId: BUILDER, company_id: BUILDER, authorUserId: P.worker.id });
    expect((await t.owner(`select company_id, author_user_id from notes where id = $1`, [r.json.note.id]))[0]).toEqual({ company_id: EVIL, author_user_id: bad.worker.id });
    expect((await t.as(P.platform, 'GET', '/v1/notes', undefined, BUILDER)).status).toBe(403); // running the platform is not being on site
  });
});

describe('roles', () => {
  const fill = (p: string) => p.replace(/\{[^}]+\}/g, randomUUID());
  it('workers and subcontractors get 403 on every console, admin and platform route; supervisors on every admin and platform one; managers on platform', async () => {
    for (const { path, method } of routes()) for (const [who, deny] of [[bad.worker, /^\/v1\/(console|admin|platform)/], [bad.sub, /^\/v1\/(console|admin|platform)/], [bad.supervisor, /^\/v1\/(admin|platform)/], [bad.manager, /^\/v1\/platform/]] as const) {
      if (deny.test(path)) expect((await t.as(who, method, fill(path), ['GET', 'DELETE'].includes(method) ? undefined : {})).status, `${who.name} ${method} ${path}`).toBe(403);
    }
  });
  it('without a token every route except the public ones is 401', async () => {
    const open = new Set(['/health', '/v1/push/key', '/v1/stream', '/v1/photos/{id}/raw', '/v1/recordings/{id}/raw', '/v1/files/{id}/raw', '/v1/files/{id}/poster']);
    for (const { path, method } of routes()) if (!open.has(path)) expect((await t.app.inject({ method: method as 'GET', url: fill(path) })).statusCode, `${method} ${path}`).toBe(401);
  });
});

describe('hostile input', () => {
  const evil = ["' OR 1=1 --", "'; DROP TABLE notes; --", '%', '_', '\\', "') UNION SELECT password FROM users --", '${7*7}', '<script>alert(1)</script>', '1; SELECT pg_sleep(5)'];
  it('in every filter: never a 500, never more rows', async () => {
    const totals = { notes: (await t.as(P.supervisor, 'GET', '/v1/notes')).json.total, issues: (await t.as(P.supervisor, 'GET', '/v1/issues')).json.total };
    for (const e of evil.map(encodeURIComponent)) for (const [what, keys] of [['notes', ['q', 'siteId', 'areaId', 'authorId', 'from', 'to', 'hasPhotos', 'limit', 'offset']], ['issues', ['q', 'siteId', 'status', 'openOnly', 'kind', 'priority', 'owner', 'sort', 'limit']]] as const) for (const k of keys) {
      const r = await t.as(P.supervisor, 'GET', `/v1/${what}?${k}=${e}`);
      expect([200, 400], `${what} ${k}=${e}`).toContain(r.status);
      if (r.status === 200) expect(r.json.total).toBeLessThanOrEqual(totals[what]);
    }
    for (const e of evil.map(encodeURIComponent)) for (const u of [`/v1/admin/audit?action=${e}`, `/v1/admin/audit?actorUserId=${e}`, `/v1/console/numbers?weeks=${e}`, `/v1/console/news?status=${e}`]) expect([200, 400], u).toContain((await t.as(P.manager, 'GET', u)).status);
  });
  it('in bodies: stored as plain text, or a 4xx', async () => {
    const text = "Robert'); DROP TABLE notes;-- <img src=x onerror=alert(1)> ${jndi:ldap://x}";
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text }))).json.note.text).toBe(text);
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: 'nul\u0000byte' }))).status).toBe(400);
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: 'a'.repeat(5000) }))).status).toBe(400);
    const post = async (payload: string, ct = 'application/json') => (await t.app.inject({ method: 'POST', url: '/v1/notes', headers: { authorization: `Bearer ${tokenFor(P.worker)}`, 'content-type': ct }, payload })).statusCode;
    expect([await post('{"a":'), await post('[]'), await post('{}', 'application/xml'), await post('x'.repeat(3 * 1024 * 1024))]).toEqual([400, 400, 415, 413]);
    expect(await post('['.repeat(100_000) + ']'.repeat(100_000))).toBeLessThan(500);
  });
});

describe('live updates', () => {
  const connect = async (ticket: string) => {
    const ac = new AbortController();
    const res = await fetch(`${base}/v1/stream?ticket=${encodeURIComponent(ticket)}`, { signal: ac.signal });
    let text = '';
    if (res.status === 200) void (async () => { const dec = new TextDecoder(); try { for await (const c of res.body!) text += dec.decode(c as Uint8Array); } catch { /* closed */ } })();
    else void res.body?.cancel();
    return { status: res.status, text: () => text, close: () => ac.abort() };
  };
  const open = async (who: Person, company: string) => connect((await t.as(who, 'POST', '/v1/stream/ticket', undefined, company)).json.ticket);
  const settle = () => new Promise((r) => setTimeout(r, 400));

  it('another company hears nothing; the right people hear ids, never words; a subcontractor hears nothing about crew notes', async () => {
    const [evil, sup, sub] = [await open(bad.manager, EVIL), await open(P.supervisor, BUILDER), await open(P.electrician, BUILDER)];
    await settle();
    await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: 'SECRET-WORDS', visibility: 'crew' }));
    await t.as(P.worker, 'POST', '/v1/issues', issueBody(harbour, { text: 'SECRET-WORDS' }));
    await settle();
    expect(sub.text()).not.toMatch(/note\.|issue\./);
    await t.as(P.manager, 'POST', '/v1/news', newsBody(harbour, { title: 'SECRET-WORDS' }));
    await t.as(P.worker, 'POST', `/v1/chat/rooms/${V.room}/messages`, { body: 'SECRET-WORDS' });
    await settle();
    expect(evil.text()).toContain('event: hello');
    expect(evil.text()).not.toMatch(/event: (note|issue|news|chat|people|me)\./);
    for (const e of ['note.created', 'issue.created', 'news.new', 'chat.message']) expect(sup.text()).toContain(`event: ${e}`);
    expect(sub.text()).toContain('event: news.new');
    for (const s of [evil, sup, sub]) { expect(s.text()).not.toContain('SECRET-WORDS'); s.close(); }
  });
  it('forged, expired and swapped tickets fail, and the ticket\'s role is not trusted', async () => {
    const secret = t.deps.config.SIGNING_SECRET;
    const ticket = (over: object, ttl = 60, key = secret) => signToken(key, { u: bad.manager.id, t: EVIL, r: 'manager', ...over }, ttl);
    for (const x of [ticket({}, 60, 'wrong'), ticket({}, -5), ticket({ t: BUILDER }), 'garbage']) expect((await connect(x)).status).toBe(401);
    const s = await connect(ticket({ u: P.worker.id, t: BUILDER, r: 'manager' }));
    await settle();
    await t.as(P.mei, 'POST', '/v1/issues', issueBody(harbour));
    await settle();
    expect(s.text()).toContain('event: hello');
    expect(s.text()).not.toContain('issue.created'); // still only a worker
    s.close();
  });
  it('stopping somebody\'s access closes their stream; one person holds at most five', async () => {
    const s = await open(P.worker, BUILDER);
    await settle();
    await t.as(P.manager, 'PATCH', `/v1/admin/members/${V.member}`, { status: 'suspended' });
    await settle();
    expect(t.deps.hub.countForUser(P.worker.id)).toBe(0);
    await t.as(P.manager, 'PATCH', `/v1/admin/members/${V.member}`, { status: 'active' });
    s.close();
    const many = await Promise.all(Array.from({ length: 8 }, () => open(P.omar, BUILDER)));
    await settle();
    expect(t.deps.hub.countForUser(P.omar.id)).toBe(5);
    many.forEach((m) => m.close());
  });
});
