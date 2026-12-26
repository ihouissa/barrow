import 'fake-indexeddb/auto';
import { createNoteBody } from '@barrow/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { HttpError, type Http } from '../src/lib/http';
import { checkFile } from '../src/lib/photos';
import { amendQueued, enqueue, enqueueEvidence, flushQueue, listQueue, retryQueued } from '../src/lib/queue-core';

const U = '11111111-1111-4111-8111-111111111111'; const C = '22222222-2222-4222-8222-222222222222'; const S = '33333333-3333-4333-8333-333333333333';
const video = { name: 'crack.mov', type: 'video/quicktime', data: new ArrayBuffer(8) };
const photo = { name: 'a.jpg', type: 'image/jpeg', data: new ArrayBuffer(4) };
const pdf = { name: 'permit.pdf', type: 'application/pdf', data: new ArrayBuffer(4) };
const note = () => { const id = crypto.randomUUID(); return enqueue({ userId: U, companyId: C, photos: [], item: { kind: 'note', body: createNoteBody.parse({ idempotencyKey: id, clientCreatedAt: new Date().toISOString(), siteId: S, noteDate: '2026-03-14', text: 'Crack in the wall' }) } }); };
const later = (files: (typeof video)[]) => enqueueEvidence({ userId: U, companyId: C, siteId: S, noteDate: '2026-03-14', noteId: 'n-9', files });
const server = (over: (path: string) => unknown = () => undefined) => vi.fn(async (path: string) => { const r = await over(path); return r ?? (path === '/v1/notes' ? { duplicate: false, note: { id: 'n-1' } } : {}); });
const paths = (h: ReturnType<typeof server>) => h.mock.calls.map(([p]) => p);
beforeEach(async () => { await (await db()).clear('queue'); });

describe('evidence for a note', () => {
  it('goes to the note that is on the server: photos together, every video or document by itself', async () => {
    await later([photo, video, photo, pdf]);
    const h = server();
    await flushQueue(h as unknown as Http, U);
    expect(paths(h)).toEqual(['/v1/notes/n-9/photos', '/v1/notes/n-9/photos']);
    await flushQueue(h as unknown as Http, U, undefined, 'files');
    expect(paths(h).slice(2)).toEqual(['/v1/notes/n-9/files', '/v1/notes/n-9/files']);
    expect(await listQueue(U)).toEqual([]);
  });
  it('a video added while the note is still on the phone goes out after the note, in its own line', async () => {
    const q = await note();
    expect(await amendQueued(q.id, { photos: [video, photo] })).toBe(true);
    const h = server();
    const r = await flushQueue(h as unknown as Http, U);
    expect(r.sent).toHaveLength(1);
    expect(paths(h)).toEqual(['/v1/notes', '/v1/notes/n-1/photos']);
    expect(await listQueue(U)).toMatchObject([{ lane: 'files', remoteId: 'n-1', evidence: true, photos: [{ name: 'crack.mov' }] }]);
    await flushQueue(h as unknown as Http, U, undefined, 'files');
    expect(paths(h).at(-1)).toBe('/v1/notes/n-1/files');
    expect(await listQueue(U)).toEqual([]);
  });
  it('a big video on a weak signal does not hold up the next note', async () => {
    await later([video]);
    let finish!: () => void;
    const h = server((p) => (p.endsWith('/files') ? new Promise<object>((r) => { finish = () => r({}); }) : undefined));
    const big = flushQueue(h as unknown as Http, U, undefined, 'files');
    await vi.waitFor(() => expect(paths(h)).toContain('/v1/notes/n-9/files'));
    await note();
    expect((await flushQueue(h as unknown as Http, U)).sent).toHaveLength(1);
    finish(); expect((await big).sent).toHaveLength(1);
  });
  it('without signal it stays on the phone and keeps the same id, so it is never stored twice', async () => {
    await later([video]);
    const id = (await listQueue(U))[0]!.photos[0]!.clientPhotoId;
    const r = await flushQueue(server(() => { throw new TypeError('offline'); }) as unknown as Http, U, undefined, 'files');
    expect(r.pending).toBe(1);
    const h = vi.fn(async (_p: string, _o: { form: FormData }) => ({}));
    await flushQueue(h as unknown as Http, U, undefined, 'files');
    expect(h.mock.calls[0]![1].form.get('clientFileId')).toBe(id);
  });
  it('a refused file stays with the reason, and can be tried again', async () => {
    await later([video]);
    const no = server(() => { throw new HttpError(422, 'video_too_long', 'x'); });
    expect((await flushQueue(no as unknown as Http, U, undefined, 'files')).failed).toBe(1);
    const [q] = await listQueue(U);
    expect(q).toMatchObject({ status: 'failed', lastError: 'A video can be 3 minutes long at most.' });
    await retryQueued(q!.id);
    expect((await flushQueue(server() as unknown as Http, U, undefined, 'files')).sent).toHaveLength(1);
  });
});

it('stops files that can never pass before they are copied', () => {
  expect(checkFile({ name: 'a.mov', type: 'video/quicktime', size: 5e6 }).ok).toBe(true);
  expect(checkFile({ name: 'plan.PDF', type: '', size: 10 }).ok).toBe(true);
  for (const f of [{ name: 'a.exe', type: 'application/x-msdownload', size: 9 }, { name: 'a.mp4', type: 'video/mp4', size: 0 }, { name: 'a.mp4', type: 'video/mp4', size: 91 * 1024 * 1024 }]) expect(checkFile(f).ok).toBe(false);
});
