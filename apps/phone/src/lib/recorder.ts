// Records speech and saves it on the phone every second. No framework here, so it can be tested on its own.
import { RECORDING_LIMITS } from '@barrow/shared';
import { db, type Draft, type Voice } from './db';

export type MicProblem = 'refused' | 'none' | 'busy' | 'unsupported';
export class MicError extends Error { constructor(public problem: MicProblem) { super(problem); } }
/** Why it ended: the person pressed Stop, time was up, or a call, another app or the lock screen took the microphone. */
export type EndReason = 'stop' | 'limit' | 'interrupted';

/** Drafts this open page is using. The rest was left behind by a page that closed. */
const mine = new Set<string>();
const PIECE_MS = 1000;
const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const pieceKey = (id: string, n: number) => `${id}/${String(n).padStart(5, '0')}`;

async function openMic(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new MicError('unsupported');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
  } catch (e) {
    const name = (e as Error).name;
    throw new MicError(name === 'NotAllowedError' || name === 'SecurityError' ? 'refused' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'busy');
  }
}

export class Take {
  readonly id = crypto.randomUUID();
  readonly ended: Promise<EndReason>;
  /** Loudness now, 0 to 1. */
  level = () => 0;
  private started = 0;
  private writes: Promise<unknown> = Promise.resolve();
  /** The same sound in memory: when the phone's storage is full, the recording can still be sent. */
  private pieces: Promise<ArrayBuffer>[] = [];
  private cleanup: (() => void)[] = [];

  private constructor(private recorder: MediaRecorder, private stream: MediaStream, private draft: Draft) {
    let end!: (r: EndReason) => void;
    this.ended = new Promise((r) => (end = r));
    let reason: EndReason = 'interrupted';
    const finish = (why: EndReason) => { if (recorder.state === 'inactive') return; reason = why; recorder.stop(); };
    this.finish = finish;
    recorder.ondataavailable = (e) => { if (e.data.size) this.keep(e.data); };
    recorder.onstop = () => void this.writes.then(() => { this.release(); end(reason); });
    recorder.onerror = () => finish('interrupted');

    const track = stream.getAudioTracks()[0]!;
    track.onended = () => finish('interrupted');
    // iPhone mutes the microphone during a call and behind the lock screen. A short hiccup is fine; longer means it is gone.
    let muted: ReturnType<typeof setTimeout> | undefined;
    track.onmute = () => { muted = setTimeout(() => finish('interrupted'), 2000); };
    track.onunmute = () => clearTimeout(muted);
    const hidden = () => {
      if (document.visibilityState === 'hidden') { if (recorder.state === 'recording') recorder.requestData(); } else if (track.readyState === 'ended' || track.muted) finish('interrupted');
    };
    const leaving = () => { if (recorder.state === 'recording') recorder.requestData(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leaving);
    const limit = setInterval(() => { if (this.seconds() >= RECORDING_LIMITS.maxSeconds) finish('limit'); }, 250);
    this.cleanup.push(() => { clearInterval(limit); clearTimeout(muted); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', leaving); });
  }
  private finish: (why: EndReason) => void;

  /** Ask for the microphone and start at once. */
  static async start(about: Pick<Draft, 'userId' | 'companyId' | 'siteId' | 'noteDate'>): Promise<Take> {
    const stream = await openMic();
    try {
      const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48_000 });
      const draft: Draft = { ...about, id: '', type: recorder.mimeType || type || 'audio/mp4', startedAt: new Date().toISOString(), seconds: 0 };
      const take = new Take(recorder, stream, draft);
      draft.id = take.id;
      mine.add(take.id);
      holdTab(take.id);
      await (await db()).put('drafts', draft);
      take.listen();
      recorder.start(PIECE_MS);
      take.started = performance.now();
      const lock = await (navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => undefined); // keep the screen on
      if (lock) take.cleanup.push(() => void lock.release().catch(() => undefined));
      return take;
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e instanceof MicError ? e : new MicError('unsupported');
    }
  }

  seconds() { return this.started ? Math.min((performance.now() - this.started) / 1000, RECORDING_LIMITS.maxSeconds) : 0; }
  stop() { this.finish('stop'); return this.ended; }

  private keep(piece: Blob) {
    const n = this.pieces.length;
    const seconds = this.draft.seconds = this.seconds();
    const bytes = piece.arrayBuffer();
    this.pieces.push(bytes);
    this.writes = this.writes.then(async () => {
      const data = await bytes;
      const tx = (await db()).transaction(['pieces', 'drafts'], 'readwrite');
      await Promise.all([tx.objectStore('pieces').put(data, pieceKey(this.id, n)), tx.objectStore('drafts').put({ ...this.draft, seconds }), tx.done]);
    }).catch(() => undefined);
  }
  /** Everything recorded so far, or null when there is nothing. */
  async voice(): Promise<Voice | null> {
    return this.pieces.length ? { clientRecordingId: this.id, type: this.draft.type, seconds: this.draft.seconds, data: join(await Promise.all(this.pieces)) } : null;
  }
  private listen() {
    try {
      const ctx = new AudioContext();
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      ctx.createMediaStreamSource(this.stream).connect(node);
      void ctx.resume();
      const data = new Uint8Array(node.fftSize);
      this.level = () => { node.getByteTimeDomainData(data); let sum = 0; for (const v of data) sum += ((v - 128) / 128) ** 2; return Math.min(1, Math.sqrt(sum / data.length) * 5); };
      this.cleanup.push(() => void ctx.close().catch(() => undefined));
    } catch { /* no meter: recording still works */ }
  }
  private release() { this.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.cleanup.forEach((f) => f()); }
}

function join(pieces: ArrayBuffer[]): ArrayBuffer {
  const all = new Uint8Array(pieces.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of pieces) { all.set(new Uint8Array(p), at); at += p.byteLength; }
  return all.buffer;
}
/** The whole recording of a draft, or null when it holds nothing. */
export async function readDraft(id: string): Promise<(Voice & { draft: Draft }) | null> {
  const d = await db();
  const draft = await d.get('drafts', id);
  const pieces = await d.getAll('pieces', IDBKeyRange.bound(`${id}/`, `${id}/~`));
  if (!draft || !pieces.length) return null;
  return { clientRecordingId: id, type: draft.type, seconds: draft.seconds, data: join(pieces), draft };
}
export async function dropDraft(id: string) {
  const d = await db();
  const tx = d.transaction(['pieces', 'drafts'], 'readwrite');
  await Promise.all([tx.objectStore('pieces').delete(IDBKeyRange.bound(`${id}/`, `${id}/~`)), tx.objectStore('drafts').delete(id), tx.done]);
  mine.delete(id);
  release.get(id)?.();
  release.delete(id);
}

/** While a page uses a draft it holds a lock, so another open tab does not take it for a lost one. The browser lets go when the page closes. */
const release = new Map<string, () => void>();
const lockName = (id: string) => `barrow-draft-${id}`;
function holdTab(id: string) { void navigator.locks?.request(lockName(id), () => new Promise<void>((r) => release.set(id, r))).catch(() => undefined); }
async function inUse(id: string) {
  if (mine.has(id)) return true;
  if (!navigator.locks) return false;
  return !(await navigator.locks.request(lockName(id), { ifAvailable: true }, async (l) => !!l));
}
/** Recordings of this person that a closed page left behind. */
export async function lostDrafts(userId: string): Promise<Draft[]> {
  const out: Draft[] = [];
  for (const d of await (await db()).getAll('drafts')) if (d.userId === userId && !(await inUse(d.id))) out.push(d);
  return out;
}
