// Save first, send later. No framework here: the same code runs in the app and in the service worker.
import { db, type Queued, type QueuedBody, type QueuedPhoto, type Voice } from './db';
import { createNoteBody } from '@barrow/shared';
import { isRetryable, type Http } from './http';
import { friendlyError } from './messages';

export interface PhotoInput {
  name: string;
  type: string;
  data: ArrayBuffer;
}

const uuid = () => crypto.randomUUID();

/** Store a note or an issue with its photos on the phone. Its id is the idempotency key, so sending twice is safe. */
export async function enqueue(args: { userId: string; companyId: string; item: QueuedBody; photos: PhotoInput[]; voice?: Voice }): Promise<Queued> {
  const q: Queued = {
    ...args.item,
    id: args.item.body.idempotencyKey,
    userId: args.userId,
    companyId: args.companyId,
    photos: args.photos.map(asQueued),
    voice: args.voice && { ...args.voice, uploaded: false },
    status: 'waiting',
    attempts: 0,
    createdAt: new Date().toISOString(),
  };
  await (await db()).put('queue', q);
  return q;
}

const isImage = (p: { type: string }) => p.type.startsWith('image/');
const asQueued = (p: PhotoInput): QueuedPhoto => ({ clientPhotoId: uuid(), name: p.name, type: p.type, data: p.data, uploaded: false });
/** Add photos, videos or documents to a note on the server. Photos go together; every big file is its own item, so one that fails does not touch the others. */
export async function enqueueEvidence(a: { userId: string; companyId: string; siteId: string; noteDate: string; noteId: string; files: PhotoInput[] }): Promise<void> {
  const d = await db();
  const images = a.files.filter(isImage);
  for (const group of [...(images.length ? [images] : []), ...a.files.filter((f) => !isImage(f)).map((f) => [f])]) {
    const id = uuid();
    const now = new Date().toISOString();
    await d.put('queue', {
      kind: 'note', body: createNoteBody.parse({ idempotencyKey: id, clientCreatedAt: now, siteId: a.siteId, noteDate: a.noteDate, hasPhotos: true }), id, userId: a.userId, companyId: a.companyId,
      photos: group.map(asQueued), status: 'waiting', remoteId: a.noteId, evidence: true, ...(isImage(group[0]!) ? {} : { lane: 'files' as const }), attempts: 0, createdAt: now,
    });
  }
}

export const listQueue = async (userId?: string): Promise<Queued[]> => {
  const all = await (await db()).getAll('queue');
  return all.filter((r) => !userId || r.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};
export const getQueued = async (id: string) => (await db()).get('queue', id);
export const removeQueued = async (id: string) => void (await (await db()).delete('queue', id));
/** Put a refused item back in line. */
export async function retryQueued(id: string) {
  const d = await db();
  const r = await d.get('queue', id);
  if (r) await d.put('queue', { ...r, status: 'waiting', lastError: undefined, photos: r.photos.map((p) => ({ ...p, failed: undefined })) });
}

export interface FlushResult {
  /** Made or confirmed on the server, with every photo. */
  sent: { queuedId: string; remoteId: string; duplicate: boolean; photosRefused: number }[];
  /** Still waiting (retryable error or not attempted). */
  pending: number;
  /** Refused by the API for good. */
  failed: number;
}

type Lane = 'notes' | 'files';
const running: Record<Lane, Promise<FlushResult> | null> = { notes: null, files: null };

/**
 * Send everything waiting for `userId`: the note or issue first, then each photo. Safe to call often.
 * - One flush at a time per context (and across tabs when Web Locks exist). The server is idempotent anyway.
 * - Network error, 5xx, 408, 429: stop and keep everything for the next attempt.
 * - Other 4xx: mark the item `failed`. On a photo: mark that photo and carry on (a virus verdict is final).
 */
export function flushQueue(http: Http, userId: string, onProgress?: () => void, lane: Lane = 'notes'): Promise<FlushResult> {
  if (running[lane]) return running[lane];
  const work = () => doFlush(http, userId, onProgress, lane);
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const p: Promise<FlushResult> = (async () => {
    if (!locks) return work();
    // The lock callback's promise is flattened by request(); await it explicitly for the types.
    return await locks.request(lane === 'notes' ? 'barrow-send' : 'barrow-send-files', { ifAvailable: true }, async (lock): Promise<FlushResult> => (lock ? work() : { sent: [], pending: (await listQueue(userId)).length, failed: 0 }));
  })();
  const tracked: Promise<FlushResult> = p.finally(() => {
    running[lane] = null;
  });
  running[lane] = tracked;
  return tracked;
}

async function doFlush(http: Http, userId: string, onProgress: (() => void) | undefined, lane: Lane): Promise<FlushResult> {
  const d = await db();
  const result: FlushResult = { sent: [], pending: 0, failed: 0 };
  const items = (await listQueue(userId)).filter((i) => (i.lane ?? 'notes') === lane);
  let stop = false;
  for (const item of items) {
    if (stop) {
      result.pending++;
      continue;
    }
    if (item.status === 'failed') {
      result.failed++;
      continue;
    }
    let r: Queued = { ...item, attempts: item.attempts + 1 };
    try {
      let duplicate = false;
      if (!r.remoteId) {
        const res = await http<{ duplicate: boolean; note?: { id: string }; issue?: { id: string } }>(`/v1/${r.kind}s`, { method: 'POST', body: r.body, companyId: r.companyId });
        r = { ...r, remoteId: (res.note ?? res.issue)!.id };
        duplicate = res.duplicate;
        await d.put('queue', r);
      }
      if (r.voice && !r.voice.uploaded) {
        // First the voice: it holds the meaning. If it is refused, everything stays on the phone (see catch), because nobody can say it again.
        const form = new FormData();
        form.append('clientRecordingId', r.voice.clientRecordingId);
        form.append('file', new Blob([r.voice.data], { type: r.voice.type }), 'voice');
        await http(`/v1/${r.kind}s/${r.remoteId}/recording`, { method: 'POST', form, companyId: r.companyId });
        r = { ...r, voice: { ...r.voice, uploaded: true } };
        await d.put('queue', r);
      }
      for (const photo of r.photos) {
        if (photo.uploaded || photo.failed) continue;
        if (lane === 'notes' && !isImage(photo)) continue; // moves to the other line below
        try {
          const form = new FormData();
          // The id goes before the file, or the API cannot read it in time.
          form.append(isImage(photo) ? 'clientPhotoId' : 'clientFileId', photo.clientPhotoId);
          form.append('file', new Blob([photo.data], { type: photo.type }), photo.name);
          await http(`/v1/${r.kind}s/${r.remoteId}/${isImage(photo) ? 'photos' : 'files'}`, { method: 'POST', form, companyId: r.companyId });
          r = markPhoto(r, photo.clientPhotoId, { uploaded: true });
        } catch (err) {
          if (isRetryable(err)) throw err;
          const msg = friendlyError(err);
          r = markPhoto(r, photo.clientPhotoId, { failed: msg });
        }
        await d.put('queue', r);
      }
      const big = lane === 'notes' ? r.photos.filter((p) => !isImage(p)) : [];
      if (big.length) await enqueueEvidence({ userId: r.userId, companyId: r.companyId, siteId: r.body.siteId, noteDate: r.kind === 'note' ? r.body.noteDate : r.createdAt.slice(0, 10), noteId: r.remoteId!, files: big });
      const refused = r.evidence && r.photos.find((p) => p.failed);
      if (refused) {
        // Nothing else tells the person about it, so it stays on the phone with the reason.
        await d.put('queue', { ...r, status: 'failed', lastError: refused.failed, photos: r.photos.filter((p) => !p.uploaded) });
        result.failed++;
        onProgress?.();
        continue;
      }
      await d.delete('queue', r.id);
      result.sent.push({ queuedId: r.id, remoteId: r.remoteId!, duplicate, photosRefused: r.photos.filter((p) => p.failed).length });
      onProgress?.();
    } catch (err) {
      const msg = friendlyError(err);
      if (isRetryable(err)) {
        await d.put('queue', { ...r, lastError: msg });
        result.pending++;
        stop = true; // Offline or server down: do not hammer with the rest.
      } else {
        await d.put('queue', { ...r, status: 'failed', lastError: msg });
        result.failed++;
      }
      onProgress?.();
    }
  }
  return result;
}

/**
 * Add a place or photos to something that may still be on the phone. Waits for a send that is going on.
 * Returns false when it has already left: then change it on the server.
 */
export async function amendQueued(id: string, o: { areaId?: string; photos?: PhotoInput[] }): Promise<boolean> {
  await running.notes?.catch(() => undefined);
  const d = await db();
  const q = await d.get('queue', id);
  if (!q || q.remoteId) return false;
  if (o.areaId !== undefined) q.body.areaId = o.areaId || null;
  q.photos.push(...(o.photos ?? []).map(asQueued));
  await d.put('queue', q);
  return true;
}

function markPhoto(r: Queued, id: string, patch: Partial<QueuedPhoto>): Queued {
  return { ...r, photos: r.photos.map((p) => (p.clientPhotoId === id ? { ...p, ...patch } : p)) };
}
