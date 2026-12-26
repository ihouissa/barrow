import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { Take, dropDraft, lostDrafts, readDraft } from '../src/lib/recorder';

const about = { userId: 'u1', companyId: 'c1', siteId: 's1', noteDate: '2026-03-14' };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

class FakeTrack { onended: (() => void) | null = null; onmute: (() => void) | null = null; onunmute: (() => void) | null = null; muted = false; readyState = 'live'; stop = vi.fn(() => { this.readyState = 'ended'; }); }
class FakeRecorder {
  static last: FakeRecorder; static types = ['audio/webm;codecs=opus'];
  static isTypeSupported = (t: string) => FakeRecorder.types.includes(t);
  state = 'inactive'; mimeType: string; ondataavailable!: (e: { data: Blob }) => void; onstop!: () => void; onerror!: () => void;
  constructor(_s: unknown, o: { mimeType?: string }) { this.mimeType = o.mimeType ?? ''; FakeRecorder.last = this; }
  start() { this.state = 'recording'; }
  say(text: string) { this.ondataavailable({ data: new Blob([text]) }); }
  requestData = vi.fn(() => this.say('~'));
  stop() { this.state = 'inactive'; this.say('.'); this.onstop(); }
}
let track: FakeTrack; let mic: () => Promise<unknown>;
beforeEach(async () => {
  track = new FakeTrack();
  mic = async () => ({ getTracks: () => [track], getAudioTracks: () => [track] });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => mic() }, configurable: true });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  FakeRecorder.types = ['audio/webm;codecs=opus'];
  const d = await db(); await d.clear('drafts'); await d.clear('pieces');
});
const words = async (id: string) => { const v = await readDraft(id); return v && new TextDecoder().decode(v.data); };

describe('recording', () => {
  it('saves every second on the phone, and the last piece when it stops', async () => {
    const t = await Take.start(about);
    FakeRecorder.last.say('one '); FakeRecorder.last.say('two '); await tick();
    expect(await words(t.id)).toBe('one two '); // already safe while still speaking
    expect(await t.stop()).toBe('stop');
    expect(await words(t.id)).toBe('one two .');
    expect((await readDraft(t.id))!.type).toBe('audio/webm;codecs=opus');
    expect(track.stop).toHaveBeenCalled(); // the microphone light goes off
  });
  it('a full phone does not lose what was said', async () => {
    const t = await Take.start(about);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    FakeRecorder.last.say('still here'); await t.stop();
    put.mockRestore();
    expect(await words(t.id)).toBeNull();
    expect(new TextDecoder().decode((await t.voice())!.data)).toBe('still here.');
  });
  it('uses mp4 on an iPhone', async () => {
    FakeRecorder.types = ['audio/mp4'];
    const t = await Take.start(about); await t.stop();
    expect((await readDraft(t.id))!.type).toBe('audio/mp4');
  });
  it('a phone call or another app takes the microphone: what was said is kept', async () => {
    const t = await Take.start(about);
    FakeRecorder.last.say('before the call'); track.onended!();
    expect(await t.ended).toBe('interrupted');
    expect(await words(t.id)).toBe('before the call.');
  });
  it('a muted microphone that stays muted ends it; a short hiccup does not', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const t = await Take.start(about);
      track.onmute!(); vi.advanceTimersByTime(1000); track.onunmute!(); vi.advanceTimersByTime(5000);
      expect(FakeRecorder.last.state).toBe('recording');
      track.onmute!(); vi.advanceTimersByTime(2500);
      expect(FakeRecorder.last.state).toBe('inactive');
      vi.useRealTimers();
      expect(await t.ended).toBe('interrupted');
    } finally { vi.useRealTimers(); }
  });
  it('the screen locks: the sound so far is written at once, and a dead microphone ends it on return', async () => {
    const t = await Take.start(about);
    const see = (v: string) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
    see('hidden');
    expect(FakeRecorder.last.requestData).toHaveBeenCalled();
    track.muted = true; see('visible');
    expect(await t.ended).toBe('interrupted');
  });
  it('stops by itself at three minutes', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const t = await Take.start(about);
    clock.mockReturnValue(1000 + 181_000);
    expect(await t.ended).toBe('limit');
    clock.mockRestore();
  });
  it.each([['NotAllowedError', 'refused'], ['NotFoundError', 'none'], ['NotReadableError', 'busy']])('%s says %s', async (name, problem) => {
    mic = async () => { throw new DOMException('x', name); };
    await expect(Take.start(about)).rejects.toMatchObject({ problem });
    expect(await (await db()).count('drafts')).toBe(0);
  });
  it('an old browser says it cannot record', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    await expect(Take.start(about)).rejects.toMatchObject({ problem: 'unsupported' });
  });
});

describe('after the app was closed while speaking', () => {
  it('finds the lost recording of this person only, never one in use, and cleans up after', async () => {
    const inUse = await Take.start(about);
    const d = await db();
    for (const [id, userId] of [['lost', 'u1'], ['other', 'u2']]) { await d.put('drafts', { ...about, id: id!, userId: userId!, type: 'audio/webm', startedAt: new Date().toISOString(), seconds: 3 }); await d.put('pieces', new TextEncoder().encode('hello').buffer as ArrayBuffer, `${id}/00000`); }
    expect((await lostDrafts('u1')).map((x) => x.id)).toEqual(['lost']);
    expect(await words('lost')).toBe('hello');
    await dropDraft('lost');
    expect(await readDraft('lost')).toBeNull();
    expect(await d.get('pieces', 'other/00000')).toBeTruthy();
    await inUse.stop();
  });
});
