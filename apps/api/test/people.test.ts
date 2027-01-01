import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILDER, P, makeApp, noteBody, someone, type Person, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string; let millbrook: string;
beforeAll(async () => { t = await makeApp('people'); [harbour, millbrook] = await Promise.all([t.site('Harbour Lane Apartments'), t.site('Millbrook')]); });
afterAll(() => t.close());
const ask = (who: Person, siteId: string, over = {}) => t.as(who, 'POST', '/v1/join-requests', { siteId, fullName: who.name, employer: 'Acme', trade: 'Painter', phone: '020 1', ...over });
const decide = (who: Person, siteId: string, what: string, body?: unknown, by = P.manager) => t.as(by, 'POST', `/v1/admin/join-requests/${siteId}/${who.id}/${what}`, body);
const idOf = async (p: Person) => (await t.owner(`select id from users where keycloak_sub = $1`, [p.id]))[0].id;
const known = async (name: string) => { const p = someone(name); await t.as(p, 'GET', '/v1/me'); return { ...p, id: p.id, uid: await idOf(p) }; };

describe('joining a site', () => {
  it('ask, wait without access, get approved with a role, then work on that site only', async () => {
    const p = await known('Nora New');
    expect((await t.as(p, 'GET', '/v1/sites/public')).json.map((s: any) => s.siteName)).toContain('Harbour Lane Apartments');
    expect((await ask(p, harbour)).status).toBe(201);
    expect((await ask(p, harbour)).status).toBe(409);
    const me = (await t.as(p, 'GET', '/v1/me')).json;
    expect(me.requests).toEqual([{ siteId: harbour, siteName: 'Harbour Lane Apartments', companyName: 'Brackenhope Construction', status: 'pending' }]);
    expect(me.memberships[0].sites).toEqual([]);
    expect((await t.as(p, 'GET', '/v1/notes')).status).toBe(403);
    const waiting = (await t.as(P.manager, 'GET', '/v1/admin/join-requests')).json;
    expect(waiting.find((r: any) => r.userId === p.uid)).toMatchObject({ siteName: 'Harbour Lane Apartments', employer: 'Acme', currentRole: null });
    expect((await decide({ ...p, id: p.uid }, harbour, 'approve', { role: 'subcontractor' }, P.supervisor)).status).toBe(403);
    expect((await decide({ ...p, id: p.uid }, harbour, 'approve', { role: 'subcontractor' })).status).toBe(200);
    expect((await decide({ ...p, id: p.uid }, harbour, 'approve', { role: 'manager' })).status).toBe(409);
    expect((await t.as(p, 'GET', '/v1/me')).json.memberships[0]).toMatchObject({ role: 'subcontractor', status: 'active', sites: [{ name: 'Harbour Lane Apartments' }] });
    expect((await t.as(p, 'POST', '/v1/notes', noteBody(harbour))).status).toBe(201);
    expect((await t.as(p, 'POST', '/v1/notes', noteBody(millbrook))).status).toBe(403);
    // A second site: a new request, the role stays as it was.
    expect((await ask(p, millbrook)).status).toBe(201);
    expect((await decide({ ...p, id: p.uid }, millbrook, 'approve', { role: 'manager' })).status).toBe(200);
    expect((await t.as(p, 'GET', '/v1/me')).json.memberships[0]).toMatchObject({ role: 'subcontractor', sites: [{}, {}] });
  });
  it('a "no" keeps them out, and they may ask again', async () => {
    const p = await known('Ned No');
    await ask(p, harbour);
    expect((await decide({ ...p, id: p.uid }, harbour, 'reject')).status).toBe(200);
    expect((await t.as(p, 'GET', '/v1/me')).json.requests[0].status).toBe('rejected');
    expect((await t.as(p, 'GET', '/v1/notes', undefined, BUILDER)).status).toBe(403);
    expect((await ask(p, harbour)).status).toBe(201);
    expect((await decide({ ...p, id: p.uid }, harbour, 'approve', {})).status).toBe(200);
    expect((await t.as(p, 'GET', '/v1/notes')).status).toBe(200);
  });
  it('a "no" for one site leaves the request for another site waiting, and the manager can still answer it', async () => {
    const p = await known('Tia Twosites');
    await ask(p, harbour);
    await ask(p, millbrook);
    const sitesWaiting = async () => (await t.as(P.manager, 'GET', '/v1/admin/join-requests')).json.filter((r: any) => r.userId === p.uid).map((r: any) => [r.siteName, r.currentRole]);
    expect(await sitesWaiting()).toHaveLength(2);
    expect((await decide({ ...p, id: p.uid }, harbour, 'reject')).status).toBe(200);
    expect(await sitesWaiting()).toEqual([[expect.stringContaining('Millbrook'), null]]);
    expect((await t.as(p, 'GET', '/v1/notes', undefined, BUILDER)).status).toBe(403);
    expect((await decide({ ...p, id: p.uid }, millbrook, 'approve', { role: 'subcontractor' })).status).toBe(200);
    expect(await sitesWaiting()).toEqual([]);
    const me = (await t.as(p, 'GET', '/v1/me')).json;
    expect(me.memberships[0]).toMatchObject({ role: 'subcontractor', status: 'active', sites: [{ id: millbrook }] });
    expect(me.requests).toMatchObject([{ siteId: harbour, status: 'rejected' }]);
  });
  it('nobody can choose their own role or approve themselves', async () => {
    const p = await known('Climber');
    await ask(p, harbour, { role: 'manager', status: 'active' });
    expect(await t.owner(`select role, status from memberships where user_id = $1`, [p.uid])).toEqual([{ role: 'worker', status: 'pending' }]);
    for (const role of ['', 'worker']) {
      await expect(t.withContext({ company: BUILDER, user: p.uid, role }, (c) => c.query(`update memberships set role = 'manager', status = 'active' where user_id = $1`, [p.uid]))).rejects.toThrow(/only a manager/);
      await t.withContext({ company: BUILDER, user: p.uid, role }, async (c) => expect((await c.query(`update site_members set status = 'active' where user_id = $1`, [p.uid])).rowCount).toBe(0));
    }
    await expect(t.withContext({ company: BUILDER, user: P.worker.id, role: 'worker' }, (c) => c.query(`insert into site_members (site_id, company_id, user_id, status) values ($1, $2, $3, 'active')`, [millbrook, BUILDER, P.worker.id]))).rejects.toThrow(/row-level security/);
  });
});

describe('managing people', () => {
  const member = async (p: Person) => (await t.as(P.manager, 'GET', '/v1/admin/members')).json.find((m: any) => m.userId === p.id);
  it('stopping access works at once and can be undone', async () => {
    const m = await member(P.mei);
    expect((await t.as(P.manager, 'PATCH', `/v1/admin/members/${m.membershipId}`, { status: 'suspended' })).status).toBe(200);
    expect((await t.as(P.mei, 'GET', '/v1/notes')).status).toBe(403);
    expect((await ask(P.mei, await t.site('Depot'))).status).toBe(409);
    await t.as(P.manager, 'PATCH', `/v1/admin/members/${m.membershipId}`, { status: 'active' });
    expect((await t.as(P.mei, 'GET', '/v1/notes')).status).toBe(200);
  });
  it('protects the last manager and your own role', async () => {
    const self = await member(P.manager);
    expect((await t.as(P.manager, 'PATCH', `/v1/admin/members/${self.membershipId}`, { role: 'worker' })).json.error).toBe('self_change');
    const dev = await member(P.supervisor);
    await t.as(P.manager, 'PATCH', `/v1/admin/members/${dev.membershipId}`, { role: 'manager' });
    expect((await t.as(P.supervisor, 'PATCH', `/v1/admin/members/${self.membershipId}`, { role: 'worker' })).status).toBe(200);
    expect((await t.as(P.manager, 'GET', '/v1/admin/members')).status).toBe(403);
    await t.as(P.supervisor, 'PATCH', `/v1/admin/members/${self.membershipId}`, { role: 'manager' });
    await t.as(P.manager, 'PATCH', `/v1/admin/members/${dev.membershipId}`, { role: 'supervisor' });
  });
  it('taking somebody off a site hides that site from them', async () => {
    const n = (await t.as(P.omar, 'POST', '/v1/notes', noteBody(harbour))).json.note;
    expect((await t.as(P.supervisor, 'DELETE', `/v1/sites/${harbour}/people/${P.omar.id}`)).status).toBe(403);
    expect((await t.as(P.manager, 'DELETE', `/v1/sites/${harbour}/people/${P.omar.id}`)).status).toBe(200);
    expect((await t.as(P.omar, 'GET', `/v1/notes/${n.id}`)).status).toBe(404);
    expect((await t.as(P.manager, 'PUT', `/v1/sites/${harbour}/people/${P.omar.id}`)).status).toBe(200);
    expect((await t.as(P.omar, 'GET', `/v1/notes/${n.id}`)).status).toBe(200);
  });
  it('the site people list has no contact details', async () => {
    const r = await t.as(P.worker, 'GET', `/v1/sites/${harbour}/people`);
    expect(r.json.length).toBeGreaterThan(5);
    expect(r.body).not.toMatch(/@|020 5550/);
    expect((await t.as(P.worker, 'GET', `/v1/sites/${millbrook}/people`)).status).toBe(404);
  });
});

describe('sites, areas and settings', () => {
  it('managers add sites; supervisors add areas on their own sites; an old area keeps its name on old notes', async () => {
    expect((await t.as(P.supervisor, 'POST', '/v1/sites', { name: 'Nope' })).status).toBe(403);
    const s = (await t.as(P.manager, 'POST', '/v1/sites', { name: 'Tern Street shops', address: '1 Tern Street' })).json;
    expect((await t.as(P.manager, 'POST', '/v1/sites', { name: 'Tern Street shops' })).status).toBe(409);
    const a = await t.as(P.manager, 'POST', `/v1/sites/${s.id}/areas`, { name: 'Roof' });
    expect(a.status).toBe(201);
    expect((await t.as(P.manager, 'POST', `/v1/sites/${s.id}/areas`, { name: 'roof' })).status).toBe(409);
    expect((await t.as(P.supervisor, 'POST', `/v1/sites/${s.id}/areas`, { name: 'Door' })).status).toBe(404);
    const n = (await t.as(P.manager, 'POST', '/v1/notes', noteBody(s.id, { areaId: a.json.id }))).json.note;
    await t.as(P.manager, 'DELETE', `/v1/areas/${a.json.id}`);
    expect((await t.as(P.manager, 'GET', `/v1/notes/${n.id}`)).json.areaName).toBe('Roof');
    const done = await t.as(P.manager, 'PUT', `/v1/sites/${s.id}`, { name: 'Tern Street shops', status: 'finished' });
    expect(done.json).toMatchObject({ status: 'finished', areas: [] });
    expect((await t.as(P.worker, 'GET', '/v1/sites/public')).body).not.toContain('Tern Street');
  });
  it('settings are checked and the phone app gets only what it needs', async () => {
    const s = (await t.as(P.manager, 'GET', '/v1/admin/settings')).json;
    expect((await t.as(P.manager, 'PUT', '/v1/admin/settings', { ...s, timeZone: 'Mars/Base' })).status).toBe(400);
    expect((await t.as(P.manager, 'PUT', '/v1/admin/settings', { ...s, emergencyNumber: '112', timeZone: 'Asia/Dubai' })).status).toBe(200);
    expect((await t.as(P.worker, 'GET', '/v1/settings/public')).json).toEqual({ siteContact: s.siteContact, emergencyNumber: '112', timeZone: 'Asia/Dubai' });
    expect((await t.as(P.supervisor, 'PUT', '/v1/admin/settings', s)).status).toBe(403);
  });
});

describe('platform admin', () => {
  it('adds a company and its first manager, exports it, and deletes it with everything in it', async () => {
    const id = (await t.as(P.platform, 'POST', '/v1/platform/companies', { name: 'Shortlived Ltd', slug: 'shortlived', type: 'main_contractor' })).json.id;
    const boss = await known('Bo Boss');
    expect((await t.as(P.platform, 'POST', `/v1/platform/companies/${id}/members`, { email: boss.email, role: 'manager' })).status).toBe(201);
    const s = (await t.as(boss, 'POST', '/v1/sites', { name: 'Only site' })).json;
    const a = (await t.as(boss, 'POST', `/v1/sites/${s.id}/areas`, { name: 'A1' })).json;
    const n = (await t.as(boss, 'POST', '/v1/notes', noteBody(s.id, { areaId: a.id }))).json.note;
    await t.as(boss, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect' });
    expect((await t.as(P.platform, 'GET', `/v1/platform/companies/${id}/export`)).status).toBe(200);
    expect((await t.as(P.platform, 'DELETE', `/v1/platform/companies/${id}`, { confirmName: 'wrong' })).status).toBe(400);
    expect((await t.as(P.platform, 'DELETE', `/v1/platform/companies/${id}`, { confirmName: 'Shortlived Ltd' })).status).toBe(200);
    for (const table of ['sites', 'areas', 'notes', 'issues', 'issue_events', 'memberships']) expect((await t.owner(`select 1 from ${table} where company_id = $1`, [id])).length, table).toBe(0);
    expect((await t.owner(`select action from audit_log where company_id = $1 order by seq desc limit 1`, [id]))[0].action).toBe('company.delete');
    expect((await t.as(P.manager, 'GET', '/v1/platform/companies')).status).toBe(403);
  });
});
