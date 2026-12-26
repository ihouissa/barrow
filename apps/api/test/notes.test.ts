import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILDER, P, SPARKS, makeApp, noteBody, png, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string; let millbrook: string; let wiring: string;
beforeAll(async () => {
  t = await makeApp('notes');
  [harbour, millbrook, wiring] = await Promise.all([t.site('Harbour Lane Apartments'), t.site('Millbrook'), t.site('Harbour Lane wiring')]);
});
afterAll(() => t.close());
const add = async (who = P.worker, over: Record<string, unknown> = {}, site = harbour, company = BUILDER) => (await t.as(who, 'POST', '/v1/notes', noteBody(site, over), company)).json.note;
const area = async (site: string) => (await t.owner(`select id, name from areas where site_id = $1 order by position limit 1`, [site]))[0];

describe('adding a note', () => {
  it('every role can add one; it carries site, area, day, writer and employer', async () => {
    const a = await area(harbour);
    for (const who of [P.manager, P.supervisor, P.worker, P.electrician]) {
      const r = await t.as(who, 'POST', '/v1/notes', noteBody(harbour, { areaId: a.id, text: `From ${who.name}` }), BUILDER);
      expect(r.status, who.name).toBe(201);
      expect(r.json).toMatchObject({ duplicate: false, note: { text: `From ${who.name}`, areaName: a.name, siteName: 'Harbour Lane Apartments', noteDate: '2026-03-14', authorName: who.name, issueId: null, visibility: 'site' } });
    }
    expect((await add(P.electrician)).authorEmployer).toBe('Ohmfield Electrical');
  });
  it('sending it twice (bad signal) makes one note', async () => {
    const body = noteBody(harbour);
    const [a, b] = await Promise.all([t.as(P.worker, 'POST', '/v1/notes', body), t.as(P.worker, 'POST', '/v1/notes', body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.json.note.id).toBe(b.json.note.id);
  });
  it('needs words or a photo, a real date, and an area of the same site', async () => {
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: '  ' }))).status).toBe(400);
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: '', hasPhotos: true }))).status).toBe(201);
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { noteDate: '2026-02-30' }))).status).toBe(400);
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { areaId: (await area(millbrook)).id }))).status).toBe(422);
  });
  it('is refused on a site the person has not joined', async () => {
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(millbrook))).status).toBe(403);
    expect((await t.as(P.pending, 'POST', '/v1/notes', noteBody(harbour))).status).toBe(403);
  });
});

describe('finding notes', () => {
  it('by words, area, person, day range and photos, newest day first', async () => {
    const a = await area(harbour);
    const old = await add(P.worker, { text: 'zebra pipe one', noteDate: '2025-01-10', areaId: a.id });
    const newer = await add(P.supervisor, { text: 'zebra pipe two', noteDate: '2025-02-10' });
    const find = async (q: string) => (await t.as(P.manager, 'GET', `/v1/notes?${q}`)).json;
    expect((await find('q=ZEBRA')).items.map((n: any) => n.id)).toEqual([newer.id, old.id]);
    expect((await find(`q=zebra&areaId=${a.id}`)).items.map((n: any) => n.id)).toEqual([old.id]);
    expect((await find(`q=zebra&authorId=${P.supervisor.id}`)).items.map((n: any) => n.id)).toEqual([newer.id]);
    expect((await find('from=2025-01-01&to=2025-01-31')).items.map((n: any) => n.id)).toEqual([old.id]);
    expect((await find('q=zebra&hasPhotos=true')).total).toBe(0);
    await t.upload(P.worker, `/v1/notes/${old.id}/photos`, await png());
    expect((await find('q=zebra&hasPhotos=true')).items[0].photos).toHaveLength(1);
    expect(await find('q=zebra&limit=1')).toMatchObject({ total: 2, items: [{ id: newer.id }] });
    expect((await find('q=%25_%25')).total).toBe(0); // wildcards are plain characters
  });
});

describe('who can see a note', () => {
  it('one company never sees another company\'s notes, by list, id, search, change, photo or issue', async () => {
    const theirs = await add(P.electrician, { text: 'SPARKS-ONLY price is too high' }, wiring, SPARKS);
    const photo = (await t.upload(P.electrician, `/v1/notes/${theirs.id}/photos`, await png(), { company: SPARKS })).json;
    // The builder's manager, and the scaffolder's manager, have the highest role in their own companies.
    for (const who of [P.manager, P.supervisor, P.scaffolder]) {
      const co = who === P.scaffolder ? undefined : BUILDER;
      const companies = co ? [co] : [BUILDER, (await t.owner(`select id from companies where slug = 'tallgate'`))[0].id];
      for (const c of companies) {
        const list = await t.as(who, 'GET', '/v1/notes?limit=100', undefined, c);
        expect(list.status).toBe(200);
        expect(list.body).not.toContain('SPARKS-ONLY');
        expect((await t.as(who, 'GET', '/v1/notes?q=SPARKS-ONLY', undefined, c)).json.total).toBe(0);
        expect((await t.as(who, 'GET', `/v1/notes?siteId=${wiring}`, undefined, c)).json.total).toBe(0);
        for (const [m, url, body] of [['GET', ''], ['PATCH', '', { text: 'changed' }], ['DELETE', ''], ['POST', '/issue', { kind: 'defect' }]] as const) {
          expect((await t.as(who, m, `/v1/notes/${theirs.id}${url}`, body, c)).status, `${who.name} ${m} ${url}`).toBe(404);
        }
        expect((await t.upload(who, `/v1/notes/${theirs.id}/photos`, await png(), { company: c })).status).toBe(404);
        expect((await t.as(who, 'GET', `/v1/photos/${photo.id}`, undefined, c)).status).toBe(404);
        expect((await t.as(who, 'POST', '/v1/notes', noteBody(wiring), c)).status).toBe(403);
      }
      expect((await t.as(who, 'GET', '/v1/notes', undefined, SPARKS)).status).toBe(403);
    }
    expect((await t.as(P.electrician, 'GET', `/v1/notes/${theirs.id}`, undefined, SPARKS)).json.text).toBe('SPARKS-ONLY price is too high');
  });
  it('the database itself refuses, even without the API in front', async () => {
    const total = Number((await t.owner(`select count(*) as n from notes where company_id = $1`, [SPARKS]))[0].n);
    expect(total).toBeGreaterThan(0);
    await t.withContext({ company: BUILDER, user: P.manager.id, role: 'manager' }, async (c) => {
      expect((await c.query(`select 1 from notes where company_id = $1`, [SPARKS])).rowCount).toBe(0);
      expect((await c.query(`update notes set text = 'x' where company_id = $1`, [SPARKS])).rowCount).toBe(0);
      expect((await c.query(`select 1 from notes where company_id = $1`, [BUILDER])).rowCount).toBeGreaterThan(0);
    });
    await expect(t.withContext({ company: BUILDER, user: P.manager.id, role: 'manager' }, (c) =>
      c.query(`insert into notes (company_id, site_id, author_user_id, author_name, text, note_date, idempotency_key, client_created_at) values ($1, $2, $3, 'x', 'x', '2026-01-01', gen_random_uuid(), now())`, [SPARKS, wiring, P.manager.id]))).rejects.toThrow(/row-level security/);
    await t.withContext({}, async (c) => expect((await c.query('select 1 from notes')).rowCount).toBe(0));
  });
  it('a person sees only the sites they joined; a manager sees all of them', async () => {
    const n = await add(P.grace, { text: 'Millbrook only' }, millbrook);
    expect((await t.as(P.supervisor, 'GET', `/v1/notes/${n.id}`)).status).toBe(404);
    expect((await t.as(P.worker, 'GET', '/v1/notes?q=Millbrook%20only')).json.total).toBe(0);
    expect((await t.as(P.manager, 'GET', `/v1/notes/${n.id}`)).status).toBe(200);
  });
  it('crew notes are hidden from subcontractors, with their photos, and a subcontractor cannot write one', async () => {
    const n = await add(P.supervisor, { text: 'crew talk', visibility: 'crew' });
    const photo = (await t.upload(P.supervisor, `/v1/notes/${n.id}/photos`, await png())).json;
    expect((await t.as(P.worker, 'GET', `/v1/notes/${n.id}`)).status).toBe(200);
    expect((await t.as(P.electrician, 'GET', `/v1/notes/${n.id}`, undefined, BUILDER)).status).toBe(404);
    expect((await t.as(P.electrician, 'GET', '/v1/notes?q=crew%20talk', undefined, BUILDER)).json.total).toBe(0);
    expect((await t.as(P.electrician, 'GET', `/v1/photos/${photo.id}`, undefined, BUILDER)).status).toBe(404);
    expect((await t.as(P.electrician, 'POST', '/v1/notes', noteBody(harbour, { visibility: 'crew' }), BUILDER)).status).toBe(403);
  });
});

describe('changing and removing', () => {
  it('only the writer changes it, and it is marked as edited', async () => {
    const n = await add();
    expect((await t.as(P.manager, 'PATCH', `/v1/notes/${n.id}`, { text: 'no' })).status).toBe(403);
    const r = await t.as(P.worker, 'PATCH', `/v1/notes/${n.id}`, { text: 'Better words', noteDate: '2026-03-15' });
    expect(r.json).toMatchObject({ text: 'Better words', noteDate: '2026-03-15' });
    expect(r.json.editedAt).toBeTruthy();
    expect((await t.as(P.worker, 'PATCH', `/v1/notes/${n.id}`, { text: '' })).status).toBe(409);
  });
  it('the writer or a manager removes it; text and stored photos are really gone', async () => {
    const n = await add(P.worker, { text: 'remove me' });
    const photo = (await t.upload(P.worker, `/v1/notes/${n.id}/photos`, await png())).json;
    const key = (await t.owner(`select object_key from photos where id = $1`, [photo.id]))[0].object_key;
    expect((await t.as(P.supervisor, 'DELETE', `/v1/notes/${n.id}`)).status).toBe(403);
    expect((await t.as(P.manager, 'DELETE', `/v1/notes/${n.id}`)).status).toBe(200);
    expect((await t.as(P.worker, 'GET', `/v1/notes/${n.id}`)).status).toBe(404);
    expect((await t.owner(`select text from notes where id = $1`, [n.id]))[0].text).toBe('');
    await expect(t.deps.storage.getFile(key)).rejects.toThrow();
  });
});

describe('turning a note into an issue', () => {
  it('copies words, area and photos, keeps the writer as reporter, links both ways, and works once', async () => {
    const a = await area(harbour);
    const n = await add(P.worker, { text: 'Rail is missing', areaId: a.id });
    await t.upload(P.worker, `/v1/notes/${n.id}/photos`, await png());
    const r = await t.as(P.supervisor, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'hazard', priority: 'urgent', ownerUserId: P.scaffolder.id });
    expect(r.status).toBe(201);
    const i = (await t.as(P.supervisor, 'GET', `/v1/issues/${r.json.issueId}`)).json;
    expect(i).toMatchObject({ text: 'Rail is missing', areaName: a.name, kind: 'hazard', priority: 'urgent', status: 'open', reporterName: P.worker.name, ownerName: P.scaffolder.name, noteId: n.id });
    expect(i.photos).toHaveLength(1);
    expect(i.events.map((e: any) => e.type)).toEqual(['from_note', 'owner']);
    expect((await t.as(P.worker, 'GET', `/v1/notes/${n.id}`)).json.issueId).toBe(i.id);
    expect((await t.as(P.mei, 'GET', `/v1/notes/${n.id}`)).json.issueId).toBeNull(); // may read the note, not the issue
    expect((await t.as(P.manager, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect' })).status).toBe(409);
    // The issue keeps its own photo when the note goes.
    await t.as(P.worker, 'DELETE', `/v1/notes/${n.id}`);
    const after = (await t.as(P.supervisor, 'GET', `/v1/issues/${i.id}`)).json;
    expect((await t.app.inject({ method: 'GET', url: after.photos[0].url })).statusCode).toBe(200);
  });
  it('the writer can do it for their own note but not choose an owner; other workers cannot', async () => {
    const n = await add(P.worker);
    expect((await t.as(P.mei, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect' })).status).toBe(403);
    expect((await t.as(P.worker, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect', ownerUserId: P.omar.id })).status).toBe(403);
    expect((await t.as(P.worker, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect' })).status).toBe(201);
  });
  it('two people at once make one issue, and a wrong owner leaves nothing behind', async () => {
    const n = await add(P.worker);
    await t.upload(P.worker, `/v1/notes/${n.id}/photos`, await png());
    expect((await t.as(P.supervisor, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect', ownerUserId: P.ana.id })).status).toBe(422);
    const rs = await Promise.all([P.supervisor, P.manager].map((w) => t.as(w, 'POST', `/v1/notes/${n.id}/issue`, { kind: 'defect' })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await t.owner(`select 1 from issues where note_id = $1`, [n.id])).length).toBe(1);
    expect((await t.as(P.supervisor, 'GET', `/v1/notes/${randomUUID()}`)).status).toBe(404);
  });
});
