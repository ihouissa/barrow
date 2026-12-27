import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILDER, P, issueBody, makeApp, png, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string;
beforeAll(async () => { t = await makeApp('issues'); harbour = await t.site('Harbour Lane Apartments'); });
afterAll(() => t.close());
const add = async (who = P.worker, over: Record<string, unknown> = {}) => (await t.as(who, 'POST', '/v1/issues', issueBody(harbour, over), BUILDER)).json.issue;
const close = { outcome: 'fixed', doneNote: 'Board screwed down.' };

describe('from report to done', () => {
  it('report, give to somebody, start, close with a record and a photo of the fix', async () => {
    const i = await add(P.worker, { priority: 'high' });
    expect(i).toMatchObject({ status: 'open', ownerName: null, reporterName: P.worker.name, priority: 'high' });
    expect((await t.as(P.supervisor, 'POST', `/v1/issues/${i.id}/owner`, { ownerUserId: P.electrician.id })).status).toBe(200);
    // The owner is a subcontractor and can now see it and work on it.
    expect((await t.as(P.electrician, 'POST', `/v1/issues/${i.id}/status`, { status: 'in_progress' }, BUILDER)).status).toBe(200);
    expect((await t.upload(P.electrician, `/v1/issues/${i.id}/photos?stage=after`, await png(), { company: BUILDER })).status).toBe(201);
    expect((await t.as(P.electrician, 'POST', `/v1/issues/${i.id}/close`, close, BUILDER)).status).toBe(200);
    const done = (await t.as(P.worker, 'GET', `/v1/issues/${i.id}`)).json;
    expect(done).toMatchObject({ status: 'closed', outcome: 'fixed', doneNote: 'Board screwed down.', closedByName: P.electrician.name });
    expect(done.photos.map((p: any) => p.stage)).toEqual(['after']);
    expect(done.events.map((e: any) => e.type)).toEqual(['reported', 'owner', 'status', 'closed']);
    expect((await t.as(P.supervisor, 'POST', `/v1/issues/${i.id}/close`, close)).status).toBe(409);
  });
  it('cannot be closed without saying what was done, in the API and in the database', async () => {
    const i = await add();
    expect((await t.as(P.supervisor, 'POST', `/v1/issues/${i.id}/close`, { outcome: 'fixed', doneNote: ' ' })).status).toBe(400);
    await expect(t.owner(`update issues set status = 'closed' where id = $1`, [i.id])).rejects.toThrow(/check constraint/);
  });
  it('sending the same report twice makes one issue', async () => {
    const body = issueBody(harbour);
    const a = await t.as(P.worker, 'POST', '/v1/issues', body);
    const b = await t.as(P.worker, 'POST', '/v1/issues', body);
    expect([a.status, b.status, b.json.duplicate]).toEqual([201, 200, true]);
    expect(b.json.issue.id).toBe(a.json.issue.id);
  });
});

describe('the list in pages', () => {
  it('shows every issue once, also when many were reported at the same moment', async () => {
    const clientCreatedAt = new Date().toISOString();
    const ids: string[] = [];
    for (let n = 0; n < 14; n += 1) ids.push((await add(P.worker, { clientCreatedAt, kind: 'defect', text: `Same moment ${n}` })).id);
    for (const sort of ['priority', 'newest', 'oldest']) {
      const seen: string[] = [];
      for (let offset = 0; offset < 14; offset += 3) {
        const page = (await t.as(P.supervisor, 'GET', `/v1/issues?q=Same%20moment&sort=${sort}&limit=3&offset=${offset}`)).json;
        expect(page.total).toBe(14);
        seen.push(...page.items.map((i: any) => i.id));
      }
      expect([...seen].sort()).toEqual([...ids].sort());
    }
  });
});

describe('who may do what', () => {
  it('workers and subcontractors see only what they reported or own; supervisors see all on their sites', async () => {
    const i = await add(P.worker, { kind: 'injury', text: 'PRIVATE cut hand' });
    for (const who of [P.mei, P.electrician]) {
      expect((await t.as(who, 'GET', `/v1/issues/${i.id}`, undefined, BUILDER)).status).toBe(404);
      expect((await t.as(who, 'GET', '/v1/issues?limit=100', undefined, BUILDER)).body).not.toContain('PRIVATE');
      expect((await t.as(who, 'POST', `/v1/issues/${i.id}/comments`, { text: 'x' }, BUILDER)).status).toBe(404);
    }
    expect((await t.as(P.supervisor, 'GET', `/v1/issues/${i.id}`)).json.reporterPhone).toBeTruthy();
    expect((await t.as(P.worker, 'GET', `/v1/issues/${i.id}`)).json.reporterPhone).toBeNull();
    expect((await t.as(P.grace, 'GET', `/v1/issues/${i.id}`)).status).toBe(404); // a supervisor on another site
  });
  it('the reporter can comment and add photos of the problem, but not assign, close or remove', async () => {
    const i = await add();
    expect((await t.as(P.worker, 'POST', `/v1/issues/${i.id}/comments`, { text: 'Still loose' })).status).toBe(200);
    expect((await t.upload(P.worker, `/v1/issues/${i.id}/photos`, await png())).status).toBe(201);
    expect((await t.upload(P.worker, `/v1/issues/${i.id}/photos?stage=after`, await png())).status).toBe(403);
    expect((await t.as(P.worker, 'POST', `/v1/issues/${i.id}/owner`, { ownerUserId: P.worker.id })).status).toBe(403);
    expect((await t.as(P.worker, 'POST', `/v1/issues/${i.id}/close`, close)).status).toBe(403);
    expect((await t.as(P.supervisor, 'DELETE', `/v1/issues/${i.id}`)).status).toBe(403);
    expect((await t.as(P.manager, 'DELETE', `/v1/issues/${i.id}`)).status).toBe(200);
    expect((await t.as(P.worker, 'GET', `/v1/issues/${i.id}`)).status).toBe(404);
  });
  it('the owner must be an active person on that site', async () => {
    const i = await add();
    for (const u of [P.grace, P.ana, P.pending]) expect((await t.as(P.supervisor, 'POST', `/v1/issues/${i.id}/owner`, { ownerUserId: u.id })).status, u.name).toBe(422);
    expect((await t.as(P.supervisor, 'POST', `/v1/issues/${i.id}/owner`, { ownerUserId: P.manager.id })).status).toBe(200);
  });
});

describe('lists and numbers', () => {
  it('filters, search and priority order', async () => {
    await add(P.worker, { text: 'giraffe low', priority: 'low' });
    const urgent = await add(P.worker, { text: 'giraffe urgent', priority: 'urgent', kind: 'damage' });
    const get = async (q: string) => (await t.as(P.supervisor, 'GET', `/v1/issues?${q}`)).json;
    expect((await get('q=giraffe&sort=priority')).items.map((i: any) => i.priority)).toEqual(['urgent', 'low']);
    expect((await get('q=giraffe&kind=damage')).items.map((i: any) => i.id)).toEqual([urgent.id]);
    expect((await get('q=giraffe&owner=none')).total).toBe(2);
    expect((await get('q=giraffe&status=closed')).total).toBe(0);
    expect((await get('openOnly=true&limit=100')).items.every((i: any) => i.status !== 'closed')).toBe(true);
    expect((await get('openOnly=false&limit=100')).items.some((i: any) => i.status === 'closed')).toBe(true);
  });
  it('numbers match a count of the tables, and stop at the site door', async () => {
    const n = (await t.as(P.supervisor, 'GET', `/v1/console/numbers?weeks=12&siteId=${harbour}`)).json;
    const c = (await t.owner(`select (select count(*)::int from notes where site_id = $1 and removed_at is null) as notes, (select count(*)::int from issues where site_id = $1 and removed_at is null) as issues,
      (select count(*)::int from issues where site_id = $1 and removed_at is null and status <> 'closed') as open`, [harbour]))[0];
    const sum = (k: string) => n.weeks.reduce((s: number, w: any) => s + w[k], 0);
    expect(n.weeks).toHaveLength(12);
    expect({ notes: sum('notes'), issues: sum('issuesOpened'), open: n.openByKind.reduce((s: number, k: any) => s + k.open, 0) }).toEqual(c);
    expect(n.newsReadShare).toBeGreaterThan(0);
    expect(n.newsReadShare).toBeLessThanOrEqual(1);
    const other = (await t.as(P.grace, 'GET', `/v1/console/numbers?weeks=12&siteId=${harbour}`)).json;
    expect(other.weeks.every((w: any) => w.notes === 0 && w.issuesOpened === 0)).toBe(true);
    expect((await t.as(P.worker, 'GET', '/v1/console/numbers')).status).toBe(403);
  });
});
