import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import webpush from 'web-push';
import { BUILDER, P, SCAFF, makeApp, mailSearch, newsBody, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string; let millbrook: string;
beforeAll(async () => { t = await makeApp('news'); [harbour, millbrook] = await Promise.all([t.site('Harbour Lane Apartments'), t.site('Millbrook')]); });
afterAll(() => t.close());
const recipients = async (id: string) => (await t.owner(`select u.email from news_recipients r join users u on u.id = r.user_id where r.news_id = $1`, [id])).map((r) => r.email.split('@')[0]).sort();
const ON_HARBOUR = ['electrician', 'leo', 'manager', 'mei', 'omar', 'scaffolder', 'sione', 'supervisor', 'worker'];

describe('who gets it', () => {
  it('site news goes to that site and the managers; company news to everybody; not to people still waiting', async () => {
    const a = await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour));
    expect([a.status, a.json.status]).toEqual([201, 'sent']);
    expect(await recipients(a.json.id)).toEqual(ON_HARBOUR);
    const all = await t.as(P.manager, 'POST', '/v1/news', newsBody(null));
    expect(await recipients(all.json.id)).toEqual([...ON_HARBOUR, 'grace'].sort());
  });
  it('can leave out subcontractors', async () => {
    const r = await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { includeSubcontractors: false }));
    expect(await recipients(r.json.id)).toEqual(['manager', 'mei', 'omar', 'sione', 'supervisor', 'worker']);
    expect((await t.as(P.electrician, 'GET', `/v1/news/${r.json.id}`, undefined, BUILDER)).status).toBe(404);
  });
  it('topic choices are respected, except for urgent news', async () => {
    await t.as(P.mei, 'PUT', '/v1/me/news-topics', { topics: ['weather'] });
    expect(await recipients((await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { kind: 'delivery' }))).json.id)).not.toContain('mei');
    expect(await recipients((await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { kind: 'weather' }))).json.id)).toContain('mei');
    expect(await recipients((await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { kind: 'delivery', urgent: true }))).json.id)).toContain('mei');
    await t.as(P.mei, 'PUT', '/v1/me/news-topics', { topics: null });
  });
  it('a supervisor cannot send to a site they are not on; workers cannot send at all', async () => {
    expect((await t.as(P.supervisor, 'POST', '/v1/news', newsBody(millbrook))).status).toBe(403);
    for (const w of [P.worker, P.electrician]) expect((await t.as(w, 'POST', '/v1/news', newsBody(harbour), BUILDER)).status).toBe(403);
  });
});

describe('who has read it', () => {
  it('opening marks delivered, pressing marks read once, and the names add up', async () => {
    const id = (await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour))).json.id;
    expect((await t.as(P.worker, 'GET', `/v1/news/${id}`)).json.readAt).toBeNull();
    const first = (await t.as(P.worker, 'POST', `/v1/news/${id}/read`)).json.readAt;
    expect(first).toBeTruthy();
    expect((await t.as(P.worker, 'POST', `/v1/news/${id}/read`)).json.readAt).toBe(first);
    const stats = (await t.as(P.supervisor, 'GET', '/v1/console/news')).json.find((n: any) => n.id === id);
    expect(stats).toMatchObject({ sentTo: 9, read: 2 }); // the writer counts as having read it
    const readers = (await t.as(P.supervisor, 'GET', `/v1/console/news/${id}/readers`)).json;
    expect(readers).toHaveLength(9);
    expect(readers.filter((r: any) => r.readAt).map((r: any) => r.name).sort()).toEqual([P.supervisor.name, P.worker.name].sort());
    expect(readers.at(-1).name).toBe(P.worker.name); // people who have not read it come first
    expect((await t.as(P.worker, 'GET', `/v1/console/news/${id}/readers`)).status).toBe(403);
    expect((await t.as(P.grace, 'GET', `/v1/console/news/${id}/readers`)).status).toBe(404);
  });
});

describe('approval', () => {
  it('waits for a manager when the company wants that; a manager\'s own news does not wait', async () => {
    const s = (await t.as(P.manager, 'GET', '/v1/admin/settings')).json;
    await t.as(P.manager, 'PUT', '/v1/admin/settings', { ...s, newsApproval: 'requires_approval' });
    expect((await t.as(P.supervisor, 'GET', '/v1/console/news-policy')).json.newsApproval).toBe('requires_approval');
    const a = (await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour))).json;
    expect(a.status).toBe('pending_approval');
    expect(await recipients(a.id)).toEqual([]);
    expect((await t.as(P.supervisor, 'POST', `/v1/news/${a.id}/approve`)).status).toBe(403);
    expect((await t.as(P.manager, 'POST', `/v1/news/${a.id}/approve`)).json.status).toBe('sent');
    expect((await recipients(a.id)).length).toBeGreaterThan(5);
    expect((await t.as(P.manager, 'POST', `/v1/news/${a.id}/approve`)).status).toBe(409);
    const b = (await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour))).json;
    expect((await t.as(P.manager, 'POST', `/v1/news/${b.id}/reject`, { reason: 'Wrong day' })).json.status).toBe('rejected');
    expect((await t.as(P.manager, 'POST', '/v1/news', newsBody(harbour))).json.status).toBe('sent');
    await t.as(P.manager, 'PUT', '/v1/admin/settings', s);
  });
});

describe('delivery', () => {
  it('urgent news is emailed to everybody but the writer; normal news is not; line breaks cannot add mail headers', async () => {
    const tag = `Zq${Date.now()}`;
    await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { title: `${tag}normal` }));
    await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { title: `${tag}urgent\r\nBcc: someone@else.test`, urgent: true }));
    await vi.waitFor(async () => expect((await mailSearch(`subject:${tag}urgent`)).length).toBe(8), 5000);
    expect(await mailSearch(`subject:${tag}normal`)).toHaveLength(0);
    for (const m of await mailSearch(`subject:${tag}urgent`)) expect(JSON.stringify([m.To, m.Cc, m.Bcc])).not.toContain('else.test');
  });
  it('the push message holds only an id, never the words', async () => {
    const spy = vi.spyOn(webpush, 'sendNotification').mockResolvedValue({ statusCode: 201, body: '', headers: {} } as never);
    await t.as(P.worker, 'POST', '/v1/push/subscriptions', { endpoint: 'https://push.example.test/1', keys: { p256dh: 'k', auth: 'a' } });
    const n = (await t.as(P.supervisor, 'POST', '/v1/news', newsBody(harbour, { title: 'Secret words', urgent: true }))).json;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0]![1] as string)).toEqual({ t: 'news', id: n.id });
    expect((spy.mock.calls[0]![2] as any).urgency).toBe('high');
    // A phone that changes hands belongs to the person who is signed in now.
    await t.as(P.omar, 'POST', '/v1/push/subscriptions', { endpoint: 'https://push.example.test/1', keys: { p256dh: 'k', auth: 'a' } });
    expect(await t.owner(`select user_id from push_subscriptions where endpoint like '%example.test/1'`)).toEqual([{ user_id: P.omar.id }]);
    spy.mockRestore();
  });
});

describe('templates', () => {
  it('managers edit, supervisors use, other companies see nothing', async () => {
    const body = { name: 'Zed', kind: 'general', title: 'T', body: 'B' };
    expect((await t.as(P.supervisor, 'POST', '/v1/news-templates', body)).status).toBe(403);
    const made = (await t.as(P.manager, 'POST', '/v1/news-templates', body)).json;
    expect((await t.as(P.supervisor, 'GET', '/v1/news-templates')).body).toContain(made.id);
    expect((await t.as(P.scaffolder, 'GET', '/v1/news-templates', undefined, SCAFF)).body).not.toContain(made.id);
    expect((await t.as(P.manager, 'PUT', `/v1/news-templates/${made.id}`, { ...body, title: 'T2', urgent: true })).json).toMatchObject({ title: 'T2', urgent: true });
    expect((await t.as(P.manager, 'DELETE', `/v1/news-templates/${made.id}`)).status).toBe(200);
  });
});
