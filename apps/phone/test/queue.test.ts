import { beforeEach, describe, expect, it } from 'vitest';
import type { CreateIssueBody, CreateNoteBody } from '@barrow/shared';
import { db } from '../src/lib/db';
import { HttpError, type Http } from '../src/lib/http';
import { amendQueued, enqueue, flushQueue, getQueued, listQueue } from '../src/lib/queue-core';

const body = (key = crypto.randomUUID()): CreateNoteBody => ({
  idempotencyKey: key, clientCreatedAt: new Date().toISOString(), siteId: 's1', areaId: null, noteDate: '2026-03-14', text: 'Test', hasPhotos: false, hasVoice: false, visibility: 'site', lat: null, lng: null,
});
const issue = (): CreateIssueBody => ({ idempotencyKey: crypto.randomUUID(), clientCreatedAt: new Date().toISOString(), siteId: 's1', areaId: null, kind: 'hazard', priority: 'normal', text: 'Loose board', hasVoice: false, lat: null, lng: null });
const bytes = (n = 8) => new Uint8Array(n).buffer;

/** Fake API that mimics the server's idempotency . */
function fakeApi(opts: { failNext?: () => unknown } = {}) {
  const notes = new Map<string, string>(); // idempotencyKey -> id
  const photos = new Map<string, string>(); // clientPhotoId -> remoteId
  const calls: string[] = [];
  const http = (async (path: string, o: { body?: any; form?: FormData } = {}) => {
    calls.push(path);
    const err = opts.failNext?.();
    if (err) throw err;
    if (path === '/v1/notes') {
      const k = o.body.idempotencyKey as string;
      const dup = notes.has(k);
      if (!dup) notes.set(k, `note-${notes.size + 1}`);
      return { duplicate: dup, note: { id: notes.get(k)! } };
    }
    const m = /^\/v1\/notes\/(.+)\/photos$/.exec(path);
    if (m) {
      photos.set(o.form!.get('clientPhotoId') as string, m[1]);
      return {};
    }
    throw new Error('unexpected ' + path);
  }) as unknown as Http;
  return { http, notes, photos, calls };
}

beforeEach(async () => {
  await (await db()).clear('queue');
});

describe('offline queue', () => {
  it('stores the note and its photos on the phone first', async () => {
    const b = body();
    const r = await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: b }, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }, { name: 'b.jpg', type: 'image/jpeg', data: bytes() }] });
    expect(r.id).toBe(b.idempotencyKey);
    expect(r.photos).toHaveLength(2);
    expect(new Set(r.photos.map((p) => p.clientPhotoId)).size).toBe(2);
    expect((await listQueue('u1')).length).toBe(1);
  });

  it('sends the note then each photo, then clears the queue', async () => {
    const api = fakeApi();
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }] });
    const res = await flushQueue(api.http, 'u1');
    expect(res.sent).toHaveLength(1);
    expect(api.calls).toEqual(['/v1/notes', '/v1/notes/note-1/photos']);
    expect(await listQueue('u1')).toHaveLength(0);
  });

  it('keeps everything on a network error and retries without creating duplicates', async () => {
    let fail = true;
    const api = fakeApi({ failNext: () => (fail ? new TypeError('Failed to fetch') : null) });
    const b = body();
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: b }, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }] });
    const first = await flushQueue(api.http, 'u1');
    expect(first).toMatchObject({ pending: 1, failed: 0 });
    expect(await getQueued(b.idempotencyKey)).toBeTruthy();
    fail = false;
    const second = await flushQueue(api.http, 'u1');
    expect(second.sent).toHaveLength(1);
    expect(api.notes.size).toBe(1);
    expect(api.photos.size).toBe(1);
  });

  it('resumes at the photo when the note is already created (crash between steps)', async () => {
    let n = 0;
    const api = fakeApi({ failNext: () => (++n === 2 ? new HttpError(503, 'scanner_unavailable', 'retry') : null) }); // 2nd call = photo
    const b = body();
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: b }, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }] });
    expect((await flushQueue(api.http, 'u1')).pending).toBe(1);
    expect((await getQueued(b.idempotencyKey))?.remoteId).toBe('note-1');
    await flushQueue(api.http, 'u1');
    expect(api.calls.filter((c) => c === '/v1/notes')).toHaveLength(1); // note not posted again
    expect(api.photos.size).toBe(1);
  });

  it('treats a server duplicate (200) as success', async () => {
    const api = fakeApi();
    const b = body();
    await api.http('/v1/notes', { body: b } as never); // already created by an earlier try whose reply was lost
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: b }, photos: [] });
    const res = await flushQueue(api.http, 'u1');
    expect(res.sent[0]).toMatchObject({ duplicate: true });
    expect(api.notes.size).toBe(1);
  });

  it('marks the item failed on a 4xx and does not retry it', async () => {
    const api = fakeApi({ failNext: () => new HttpError(400, 'validation_error', 'bad') });
    const b = body();
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: b }, photos: [] });
    expect(await flushQueue(api.http, 'u1')).toMatchObject({ failed: 1, pending: 0 });
    const before = api.calls.length;
    await flushQueue(api.http, 'u1');
    expect(api.calls.length).toBe(before);
    expect((await getQueued(b.idempotencyKey))?.status).toBe('failed');
  });

  it('drops a photo refused for good (422 malware) but still delivers the item', async () => {
    let n = 0;
    const api = fakeApi({ failNext: () => (++n === 2 ? new HttpError(422, 'malware_detected', 'bad file') : null) });
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }] });
    const res = await flushQueue(api.http, 'u1');
    expect(res.sent).toHaveLength(1);
    expect(await listQueue('u1')).toHaveLength(0);
  });

  it('only sends items of the signed-in user and shares one flush between concurrent calls', async () => {
    const api = fakeApi();
    await enqueue({ userId: 'other', companyId: 'c1', item: { kind: 'note', body: body() }, photos: [] });
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, photos: [] });
    const [a, b] = await Promise.all([flushQueue(api.http, 'u1'), flushQueue(api.http, 'u1')]);
    expect(a).toBe(b);
    expect(api.notes.size).toBe(1);
    expect(await listQueue('other')).toHaveLength(1);
  });

  it('sends notes and issues to their own address, oldest first', async () => {
    const calls: string[] = [];
    const http = (async (path: string) => { calls.push(path); return { duplicate: false, note: { id: 'n1' }, ...(path === '/v1/issues' ? { note: undefined, issue: { id: 'i1' } } : {}) }; }) as unknown as Http;
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'issue', body: issue() }, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }] });
    await new Promise((r) => setTimeout(r, 5));
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, photos: [] });
    await flushQueue(http, 'u1');
    expect(calls).toEqual(['/v1/issues', '/v1/issues/i1/photos', '/v1/notes']);
  });

  const voice = () => ({ clientRecordingId: crypto.randomUUID(), type: 'audio/webm', seconds: 5, data: bytes() });
  it('sends the voice before the photos, once, with its own id', async () => {
    const calls: [string, unknown][] = [];
    const http = (async (path: string, o: { form?: FormData }) => { calls.push([path, o.form?.get('clientRecordingId')]); return { duplicate: false, note: { id: 'n1' } }; }) as unknown as Http;
    const v = voice();
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: { ...body(), text: '', hasVoice: true } }, voice: v, photos: [{ name: 'a.jpg', type: 'image/jpeg', data: bytes() }] });
    await flushQueue(http, 'u1');
    expect(calls).toEqual([['/v1/notes', undefined], ['/v1/notes/n1/recording', v.clientRecordingId], ['/v1/notes/n1/photos', null]]);
  });
  it('signal lost between note and voice: only the voice is sent again', async () => {
    let n = 0; const calls: string[] = [];
    const http = (async (path: string) => { calls.push(path); if (++n === 2) throw new TypeError('Failed to fetch'); return { duplicate: false, note: { id: 'n1' } }; }) as unknown as Http;
    await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, voice: voice(), photos: [] });
    expect((await flushQueue(http, 'u1')).pending).toBe(1);
    expect((await flushQueue(http, 'u1')).sent).toHaveLength(1);
    expect(calls).toEqual(['/v1/notes', '/v1/notes/n1/recording', '/v1/notes/n1/recording']);
  });
  it('a refused recording is never thrown away: it stays on the phone', async () => {
    const http = (async (path: string) => { if (path.endsWith('/recording')) throw new HttpError(415, 'invalid_audio', 'x'); return { duplicate: false, note: { id: 'n1' } }; }) as unknown as Http;
    const q = await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, voice: voice(), photos: [] });
    expect((await flushQueue(http, 'u1')).failed).toBe(1);
    expect(await getQueued(q.id)).toMatchObject({ status: 'failed', lastError: 'This recording could not be read.', voice: { seconds: 5 } });
  });
  it('a place and a photo can be added while it still waits, and not after it left', async () => {
    const q = await enqueue({ userId: 'u1', companyId: 'c1', item: { kind: 'note', body: body() }, voice: voice(), photos: [] });
    expect(await amendQueued(q.id, { areaId: 'a1', photos: [{ name: 'b.jpg', type: 'image/jpeg', data: bytes() }] })).toBe(true);
    expect(await getQueued(q.id)).toMatchObject({ body: { areaId: 'a1' }, photos: [{ name: 'b.jpg', uploaded: false }] });
    await flushQueue((async () => ({ duplicate: false, note: { id: 'n1' } })) as unknown as Http, 'u1');
    expect(await amendQueued(q.id, { areaId: 'a2' })).toBe(false);
  });
});
