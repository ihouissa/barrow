import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILDER, P, SCAFF, SPARKS, issueBody, makeApp, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string; let room: string;
beforeAll(async () => { t = await makeApp('chat'); harbour = await t.site('Harbour Lane Apartments'); room = (await t.owner('select id from chat_rooms'))[0].id; });
afterAll(() => t.close());
const say = (who: typeof P.manager, body: string, co: string, r = room) => t.as(who, 'POST', `/v1/chat/rooms/${r}/messages`, { body }, co);
const read = (who: typeof P.manager, co: string, r = room) => t.as(who, 'GET', `/v1/chat/rooms/${r}/messages`, undefined, co);

describe('talking', () => {
  it('main contractor and both subcontractors see each other\'s messages, with the company name', async () => {
    expect((await say(P.worker, 'hello from the builder', BUILDER)).status).toBe(201);
    expect((await say(P.ana, 'hello from scaffolding', SCAFF)).status).toBe(201);
    const seen = (await read(P.electrician, SPARKS)).json;
    expect(seen.at(-1)).toMatchObject({ body: 'hello from scaffolding', companyName: 'Tallgate Scaffolding', authorName: P.ana.name });
    expect(seen.at(-2).body).toBe('hello from the builder');
    expect((await t.as(P.electrician, 'GET', '/v1/chat/rooms', undefined, SPARKS)).json[0]).toMatchObject({ id: room, last: { body: 'hello from scaffolding' } });
  });
  it('the builder\'s people on other sites are not in it', async () => {
    expect((await read(P.grace, BUILDER)).status).toBe(404);
    expect((await say(P.grace, 'x', BUILDER)).status).toBe(404);
    expect((await t.as(P.grace, 'GET', '/v1/chat/rooms')).json).toEqual([]);
  });
  it('older messages load with before=', async () => {
    const all = (await read(P.manager, BUILDER)).json;
    const page = (await t.as(P.manager, 'GET', `/v1/chat/rooms/${room}/messages?limit=2&before=${all.at(-1).id}`)).json;
    expect(page.map((m: any) => m.id)).toEqual(all.slice(-3, -1).map((m: any) => m.id));
  });
  it('messages of the same moment are all there, one time each, page after page', async () => {
    await t.owner(`insert into chat_messages (room_id, company_id, author_user_id, author_name, company_name, body, created_at) select $1, $2, $3, 'Ruth', 'Builder', 'same moment ' || n, '2026-01-05T08:00:00Z' from generate_series(1, 7) n`, [room, BUILDER, P.manager.id]);
    const page = async (before?: string) => (await t.as(P.manager, 'GET', `/v1/chat/rooms/${room}/messages?limit=2${before ? `&before=${before}` : ''}`)).json;
    const seen: any[] = [];
    for (let p = await page(); p.length; p = await page(p[0].id)) seen.unshift(...p);
    expect(seen.filter((m) => m.body.startsWith('same moment'))).toHaveLength(7);
    expect(seen.map((m) => m.id)).toEqual((await read(P.manager, BUILDER)).json.map((m: any) => m.id));
  });
});

describe('sharing an issue', () => {
  it('shows kind, place and words to the others, without names, phones or access to the issue', async () => {
    const i = (await t.as(P.worker, 'POST', '/v1/issues', issueBody(harbour, { text: 'Shared words' }))).json.issue;
    expect((await t.as(P.worker, 'POST', `/v1/chat/rooms/${room}/share-issue`, { issueId: i.id })).status).toBe(403);
    expect((await t.as(P.supervisor, 'POST', `/v1/chat/rooms/${room}/share-issue`, { issueId: i.id, note: 'Please look' })).status).toBe(201);
    const m = (await read(P.scaffolder, SCAFF)).json.at(-1);
    expect(m).toMatchObject({ kind: 'issue', body: 'Please look', data: { text: 'Shared words', kind: 'hazard' } });
    expect(JSON.stringify(m)).not.toContain(P.worker.name);
    expect((await t.as(P.scaffolder, 'GET', `/v1/issues/${i.id}`, undefined, SCAFF)).status).toBe(404);
    expect((await t.as(P.scaffolder, 'POST', `/v1/chat/rooms/${room}/share-issue`, { issueId: i.id }, SCAFF)).status).toBe(404); // not their issue
  });
});

describe('taking a message down', () => {
  it('writer, own manager or site manager; nobody else; the words are erased', async () => {
    const m = (await say(P.ana, 'oops', SCAFF)).json;
    expect((await t.as(P.electrician, 'DELETE', `/v1/chat/messages/${m.id}`, undefined, SPARKS)).status).toBe(404);
    expect((await t.as(P.supervisor, 'DELETE', `/v1/chat/messages/${m.id}`)).status).toBe(404);
    expect((await t.as(P.manager, 'DELETE', `/v1/chat/messages/${m.id}`)).status).toBe(200);
    expect((await read(P.ana, SCAFF)).json.at(-1)).toMatchObject({ id: m.id, removed: true, body: '' });
    expect((await t.owner(`select body from chat_messages where id = $1`, [m.id]))[0].body).toBe('');
    const mine = (await say(P.leo, 'typo', SPARKS)).json;
    expect((await t.as(P.leo, 'DELETE', `/v1/chat/messages/${mine.id}`, undefined, SPARKS)).status).toBe(200);
  });
});

describe('joining and leaving', () => {
  it('an invited company sees only the invitation until its manager joins; leaving ends access at once', async () => {
    const made = await t.as(P.manager, 'POST', '/v1/chat/rooms', { siteId: harbour, name: 'Crane crew', companyIds: [SPARKS] });
    expect(made.status).toBe(201);
    const id = made.json.id;
    await say(P.supervisor, 'EARLY-WORDS', BUILDER, id);
    expect((await read(P.electrician, SPARKS, id)).status).toBe(404);
    expect((await say(P.electrician, 'x', SPARKS, id)).status).toBe(404);
    const inv = await t.as(P.electrician, 'GET', '/v1/chat/invitations', undefined, SPARKS);
    expect(inv.json.find((r: any) => r.roomId === id)).toMatchObject({ name: 'Crane crew', hostName: 'Brackenhope Construction', joined: false, isHost: false });
    expect(inv.body).not.toContain('EARLY-WORDS');
    expect((await t.as(P.leo, 'PUT', `/v1/chat/rooms/${id}/joined`, { joined: true }, SPARKS)).status).toBe(403);
    expect((await t.as(P.scaffolder, 'PUT', `/v1/chat/rooms/${id}/joined`, { joined: true }, SCAFF)).status).toBe(404); // not invited
    expect((await t.as(P.electrician, 'PUT', `/v1/chat/rooms/${id}/joined`, { joined: true }, SPARKS)).status).toBe(200);
    expect((await read(P.leo, SPARKS, id)).body).toContain('EARLY-WORDS');
    await t.as(P.electrician, 'PUT', `/v1/chat/rooms/${id}/joined`, { joined: false }, SPARKS);
    expect((await read(P.leo, SPARKS, id)).status).toBe(404);
  });
  it('the host cannot say yes for another company, and cannot use somebody else\'s site', async () => {
    const id = (await t.as(P.manager, 'POST', '/v1/chat/rooms', { siteId: harbour, name: 'Second', companyIds: [SCAFF] })).json.id;
    await expect(t.withContext({ company: BUILDER, user: P.manager.id, role: 'manager' }, (c) => c.query(`insert into chat_participants (room_id, company_id, joined) values ($1, $2, true)`, [id, SPARKS]))).rejects.toThrow(/row-level security/);
    await t.withContext({ company: BUILDER, user: P.manager.id, role: 'manager' }, async (c) => expect((await c.query(`update chat_participants set joined = true where room_id = $1 and company_id = $2`, [id, SCAFF])).rowCount).toBe(0));
    expect((await t.as(P.electrician, 'POST', '/v1/chat/rooms', { siteId: harbour, name: 'Mine', companyIds: [BUILDER] }, SPARKS)).status).toBe(404);
  });
});
