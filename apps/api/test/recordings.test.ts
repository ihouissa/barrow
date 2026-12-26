import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signQuery } from '../src/services/sign.js';
import { SpeechServiceAway, type Heard } from '../src/services/speech.js';
import { RETRY_AFTER, runOneSpeechJob } from '../src/services/speechQueue.js';
import { BUILDER, P, SCAFF, SPARKS, issueBody, makeApp, noteBody, sound, type Person, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string;
let hear: () => Promise<Heard>;
beforeAll(async () => { t = await makeApp('voice', {}, { transcriber: { transcribe: () => hear() } }); harbour = await t.site('Harbour Lane Apartments'); });
afterAll(() => t.close());
beforeEach(async () => { hear = async () => ({ words: 'the pump is running', language: 'en' }); await t.owner(`update recordings set removed_at = now() where state in ('waiting','working') and removed_at is null`); });

const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD', 'ANTIVIRUS-TEST-FILE!$H+H*'].join('-');
const file = (args: string[], seconds = 2) => { const f = join(mkdtempSync(join(tmpdir(), 'bv-')), 'a'); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=300:duration=${seconds}`, ...args, f]); return execFileSync('cat', [f], { maxBuffer: 1 << 26 }); };
const note = async (who: Person = P.worker, over = {}) => (await t.as(who, 'POST', '/v1/notes', noteBody(harbour, { text: '', hasVoice: true, ...over }), BUILDER)).json.note.id as string;
const send = (who: Person, id: string, data: Buffer<ArrayBufferLike> = sound(2), clientRecordingId: string = randomUUID(), kind = 'notes', company = BUILDER) => t.upload(who, `/v1/${kind}/${id}/recording`, data, { type: 'audio/webm', fields: { clientRecordingId }, company });
const read = async (id: string, who: Person = P.worker) => (await t.as(who, 'GET', `/v1/notes/${id}`, undefined, BUILDER)).json;
const spoken = async (who: Person = P.worker, over = {}) => { const id = await note(who, over); const r = (await send(who, id)).json; await runOneSpeechJob(t.deps); return { id, rec: r.id as string }; };

describe('sending a recording', () => {
  it('takes what Android, iPhone and other browsers record, whatever they call it, and stores one plain format', async () => {
    const kinds: [string, Buffer][] = [
      ['webm (Android, Chrome)', sound(2)], ['mp4 (iPhone)', file(['-c:a', 'aac', '-f', 'mp4'])], ['mp4 in pieces (iPhone, saved every second)', sound(2, ['-c:a', 'aac', '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov'])],
      ['ogg (Firefox)', sound(2, ['-c:a', 'libopus', '-f', 'ogg'])], ['wav', sound(2, ['-f', 'wav'])], ['mp3', sound(2, ['-f', 'mp3'])],
    ];
    for (const [name, data] of kinds) {
      const r = await send(P.worker, await note(), data);
      expect(r.status, `${name} ${r.body}`).toBe(201);
      expect(r.json, name).toMatchObject({ state: 'waiting', words: '', editedBy: null });
      expect(r.json.seconds, name).toBeCloseTo(2, 0);
    }
  });
  it('title, device and position in the file are gone after storing', async () => {
    const id = await note();
    const marked = file(['-c:a', 'aac', '-metadata', 'title=SECRET-TITLE', '-metadata', 'location=-36.85+174.76/', '-metadata', 'artist=SECRET-PHONE', '-f', 'mp4', '-movflags', 'use_metadata_tags']);
    expect(marked.toString('latin1')).toContain('SECRET-TITLE');
    await send(P.worker, id, marked);
    const bytes = await t.deps.storage.getFile((await t.owner(`select object_key from recordings where note_id = $1`, [id]))[0].object_key);
    expect(bytes.toString('latin1')).not.toMatch(/SECRET|174\.76|ID3|Lavf/);
    expect([bytes[0], bytes[1]! & 0xe0]).toEqual([0xff, 0xe0]); // starts straight with sound
  });
  it('a recording cut off in the middle keeps what was said so far', async () => {
    const whole = sound(6);
    const r = await send(P.worker, await note(), whole.subarray(0, Math.floor(whole.length * 0.6)));
    expect(r.status).toBe(201);
    expect(r.json.seconds).toBeGreaterThan(2);
  });
  it('other files, viruses, silence of no length, too long and too big are refused, and nothing is stored', async () => {
    const id = await note();
    const cases: [Buffer, number, string][] = [
      [Buffer.from('<html>not sound at all</html>'), 415, 'unsupported_audio_type'], [Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(4000, 7)]), 415, 'invalid_audio'],
      [Buffer.from(EICAR), 422, 'malware_detected'], [sound(0.1), 422, 'too_short'], [sound(200, ['-c:a', 'libopus', '-b:a', '8k', '-f', 'webm']), 422, 'too_long'], [Buffer.alloc(10 * 1024 * 1024 + 1024, 1), 413, 'file_too_large'],
    ];
    for (const [data, status, error] of cases) { const r = await send(P.worker, id, data); expect([r.status, r.json.error]).toEqual([status, error]); }
    // A playlist that tries to make the converter open another file or address.
    expect((await send(P.worker, id, Buffer.from('#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\nhttp://127.0.0.1:6700/health\n'))).status).toBe(415);
    expect(await t.owner(`select 1 from recordings where note_id = $1`, [id])).toEqual([]);
  });
  it('sending again after a lost answer makes one recording, and a second one is refused', async () => {
    const id = await note(); const key = randomUUID(); const data = sound(1);
    const rs = await Promise.all([send(P.worker, id, data, key), send(P.worker, id, data, key)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(rs[0]!.json.id).toBe(rs[1]!.json.id);
    expect((await send(P.worker, id)).json.error).toBe('has_recording');
  });
  it('a note needs something: words, a photo or a voice', async () => {
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: '' }))).status).toBe(400);
    expect((await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: '', hasVoice: true }))).status).toBe(201);
  });
});

describe('who can listen, read and change', () => {
  it('another company gets nothing: not by id, search, words, link or upload', async () => {
    const mine = await t.site('Harbour Lane wiring');
    const id = (await t.as(P.electrician, 'POST', '/v1/notes', noteBody(mine, { text: '', hasVoice: true }), SPARKS)).json.note.id;
    hear = async () => ({ words: 'SPARKS-SECRET quote', language: 'en' });
    const rec = (await send(P.electrician, id, sound(1), randomUUID(), 'notes', SPARKS)).json;
    await runOneSpeechJob(t.deps);
    for (const [who, co] of [[P.manager, BUILDER], [P.scaffolder, SCAFF]] as const) {
      for (const [m, url, body] of [['GET', ''], ['PATCH', '', { words: 'x' }], ['POST', '/retry']] as const) expect((await t.as(who, m, `/v1/recordings/${rec.id}${url}`, body, co)).status, `${m} ${url}`).toBe(404);
      expect((await t.as(who, 'GET', '/v1/notes?q=SPARKS-SECRET', undefined, co)).json.total).toBe(0);
      expect((await send(who, id, sound(1), randomUUID(), 'notes', co)).status).toBe(404);
      const exp = Math.floor(Date.now() / 1000) + 300;
      expect((await t.app.inject({ method: 'GET', url: `/v1/recordings/${rec.id}/raw?t=${co}&exp=${exp}&sig=${signQuery(t.deps.config.SIGNING_SECRET, `voice.${rec.id}.${co}.${exp}`)}` })).statusCode).toBe(404);
    }
    await t.withContext({ company: BUILDER, user: P.manager.id, role: 'manager' }, async (c) => {
      expect((await c.query(`select 1 from recordings where company_id = $1`, [SPARKS])).rowCount).toBe(0);
      expect((await c.query(`update recordings set words = 'x' where company_id = $1`, [SPARKS])).rowCount).toBe(0);
    });
  });
  it('a crew-only recording stays hidden from subcontractors; other sites cannot hear it', async () => {
    const { rec } = await spoken(P.supervisor, { visibility: 'crew' });
    expect((await t.as(P.worker, 'GET', `/v1/recordings/${rec}`)).status).toBe(200);
    expect((await t.as(P.electrician, 'GET', `/v1/recordings/${rec}`, undefined, BUILDER)).status).toBe(404);
    expect((await t.as(P.grace, 'GET', `/v1/recordings/${rec}`)).status).toBe(404);
  });
  it('only the speaker can add it; the speaker and supervisors can correct it', async () => {
    const empty = await note();
    expect((await send(P.mei, empty)).status).toBe(403);
    const { rec } = await spoken();
    expect((await t.as(P.mei, 'PATCH', `/v1/recordings/${rec}`, { words: 'x' })).status).toBe(403);
    expect((await t.as(P.worker, 'PATCH', `/v1/recordings/${rec}`, { words: 'one' })).json).toMatchObject({ words: 'one', editedBy: P.worker.name });
    expect((await t.as(P.supervisor, 'PATCH', `/v1/recordings/${rec}`, { words: 'two' })).json).toMatchObject({ words: 'two', editedBy: P.supervisor.name });
  });
  it('the link plays without signing in, jumps to any part, and cannot be bent', async () => {
    const { id } = await spoken();
    const url = (await read(id)).recording.url as string;
    const get = (u: string, range?: string) => t.app.inject({ method: 'GET', url: u, headers: range ? { range } : {} });
    const all = await get(url);
    const size = all.rawPayload.length;
    expect([all.statusCode, all.headers['content-type'], all.headers['accept-ranges']]).toEqual([200, 'audio/mpeg', 'bytes']);
    const probe = await get(url, 'bytes=0-1'); // what Safari asks first
    expect([probe.statusCode, probe.headers['content-range'], probe.rawPayload.length]).toEqual([206, `bytes 0-1/${size}`, 2]);
    const middle = await get(url, `bytes=${size - 100}-`);
    expect(middle.rawPayload.equals(all.rawPayload.subarray(size - 100))).toBe(true);
    expect((await get(url, 'bytes=-50')).rawPayload).toHaveLength(50);
    expect((await get(url, `bytes=${size}-`)).statusCode).toBe(416);
    expect((await get(url, 'bytes=x')).statusCode).toBe(200);
    for (const bad of [url.replace(/exp=\d+/, 'exp=1'), url.replace(/exp=\d+/, 'exp=9999999999'), url.replace(/sig=.{6}/, 'sig=AAAAAA'), url.replace(/t=[0-9a-f-]+/, `t=${SPARKS}`)]) expect((await get(bad)).statusCode).toBe(403);
    expect((await get(url.replace('recordings', 'photos'))).statusCode).toBe(403); // a link opens one kind of file only
  });
});

describe('from sound to words', () => {
  it('the words appear on the note, marked as written by the computer, and can be found', async () => {
    hear = async () => ({ words: 'الدرابزين في الطابق الثالث مكسور', language: 'ar' });
    const { id } = await spoken();
    expect((await read(id)).recording).toMatchObject({ state: 'ready', words: 'الدرابزين في الطابق الثالث مكسور', language: 'ar', editedBy: null });
    const found = (await t.as(P.manager, 'GET', `/v1/notes?q=${encodeURIComponent('الثالث')}`)).json;
    expect(found.items.map((n: any) => n.id)).toEqual([id]);
  });
  it('nobody spoke: it says so and keeps the recording', async () => {
    hear = async () => ({ words: '', language: null });
    const { id, rec } = await spoken();
    const n = await read(id);
    expect(n.recording).toMatchObject({ id: rec, state: 'silent', words: '' });
    expect((await t.app.inject({ method: 'GET', url: n.recording.url })).statusCode).toBe(200);
  });
  it('a person\'s words win over the computer, also when they come first', async () => {
    const id = await note(); const rec = (await send(P.worker, id)).json.id;
    let go!: () => void; const started = new Promise<void>((r) => { hear = async () => { r(); await new Promise<void>((x) => { go = x; }); return { words: 'wrong', language: 'en' }; }; });
    const job = runOneSpeechJob(t.deps);
    await started;
    await t.as(P.worker, 'PATCH', `/v1/recordings/${rec}`, { words: 'right' });
    go(); await job;
    expect((await read(id)).recording).toMatchObject({ words: 'right', editedBy: P.worker.name, state: 'ready' });
  });
  it('a failed try is repeated later, then given up, and a person can ask again; the sound is always there', async () => {
    const id = await note(); const rec = (await send(P.worker, id)).json.id;
    hear = async () => { throw new Error('broken'); };
    for (let i = 0; i <= RETRY_AFTER.length; i++) {
      expect(await runOneSpeechJob(t.deps)).toBe(true);
      expect((await read(id)).recording.state).toBe(i < RETRY_AFTER.length ? 'waiting' : 'failed');
      expect(await runOneSpeechJob(t.deps)).toBe(false); // not before its time
      await t.owner(`update recordings set next_try_at = now() where id = $1`, [rec]);
    }
    expect((await t.app.inject({ method: 'GET', url: (await read(id)).recording.url })).statusCode).toBe(200);
    hear = async () => ({ words: 'now it works', language: 'en' });
    expect((await t.as(P.worker, 'POST', `/v1/recordings/${rec}/retry`)).json.state).toBe('waiting');
    await runOneSpeechJob(t.deps);
    expect((await read(id)).recording.words).toBe('now it works');
    expect((await t.as(P.worker, 'POST', `/v1/recordings/${rec}/retry`)).status).toBe(409);
  });
  it('while the speech service is away nothing is counted against the recording', async () => {
    const id = await note(); const rec = (await send(P.worker, id)).json.id;
    hear = async () => { throw new SpeechServiceAway('away'); };
    for (let i = 0; i < 8; i++) { await runOneSpeechJob(t.deps); await t.owner(`update recordings set next_try_at = now() where id = $1`, [rec]); }
    expect((await t.owner(`select state, attempts from recordings where id = $1`, [rec]))[0]).toEqual({ state: 'waiting', attempts: 0 });
  });
  it('one at a time, oldest first, and a job lost in a crash is picked up again', async () => {
    const ids = [await note(), await note()];
    for (const id of ids) await send(P.worker, id);
    let busy = 0; let most = 0;
    hear = async () => { most = Math.max(most, ++busy); await new Promise((r) => setTimeout(r, 60)); busy--; return { words: 'ok', language: 'en' }; };
    await Promise.all([runOneSpeechJob(t.deps), runOneSpeechJob(t.deps), runOneSpeechJob(t.deps)]);
    expect(most).toBe(1);
    expect([(await read(ids[0]!)).recording.state, (await read(ids[1]!)).recording.state]).toEqual(['ready', 'waiting']);
    await t.owner(`update recordings set state = 'working', attempts = 1, lease_until = now() - interval '1 second' where note_id = $1`, [ids[1]]);
    expect(await runOneSpeechJob(t.deps)).toBe(true);
    expect((await read(ids[1]!)).recording.state).toBe('ready');
  });
});

describe('issues', () => {
  it('a spoken note becomes an issue with its own copy of the sound and the corrected words', async () => {
    const { id, rec } = await spoken();
    await t.as(P.worker, 'PATCH', `/v1/recordings/${rec}`, { words: 'Rail is loose on level 3' });
    const issueId = (await t.as(P.supervisor, 'POST', `/v1/notes/${id}/issue`, { kind: 'hazard' })).json.issueId;
    await t.as(P.worker, 'DELETE', `/v1/notes/${id}`);
    const i = (await t.as(P.supervisor, 'GET', `/v1/issues/${issueId}`)).json;
    expect(i.recordings).toHaveLength(1);
    expect(i.recordings[0]).toMatchObject({ stage: 'before', words: 'Rail is loose on level 3', editedBy: P.worker.name });
    expect((await t.app.inject({ method: 'GET', url: i.recordings[0].url })).statusCode).toBe(200);
    expect((await t.as(P.supervisor, 'GET', '/v1/issues?q=loose%20on%20level')).json.items.map((x: any) => x.id)).toEqual([issueId]);
  });
  it('a note still waiting for its words gives the issue a recording that also gets them', async () => {
    const id = await note(); await send(P.worker, id);
    const issueId = (await t.as(P.supervisor, 'POST', `/v1/notes/${id}/issue`, { kind: 'hazard' })).json.issueId;
    while (await runOneSpeechJob(t.deps)) { /* both */ }
    expect((await t.as(P.supervisor, 'GET', `/v1/issues/${issueId}`)).json.recordings[0].words).toBe('the pump is running');
  });
  it('report by voice, fix by voice: closing without words needs a recording of the fix', async () => {
    expect((await t.as(P.worker, 'POST', '/v1/issues', issueBody(harbour, { text: '' }))).status).toBe(400);
    const id = (await t.as(P.worker, 'POST', '/v1/issues', issueBody(harbour, { text: '', hasVoice: true }))).json.issue.id;
    expect((await send(P.worker, id, sound(1), randomUUID(), 'issues')).status).toBe(201);
    await t.as(P.supervisor, 'POST', `/v1/issues/${id}/owner`, { ownerUserId: P.electrician.id });
    expect((await t.as(P.electrician, 'POST', `/v1/issues/${id}/close`, { outcome: 'fixed' }, BUILDER)).json.error).toBe('say_what_was_done');
    expect((await t.upload(P.worker, `/v1/issues/${id}/recording?stage=after`, sound(1), { company: BUILDER })).status).toBe(403);
    expect((await t.upload(P.electrician, `/v1/issues/${id}/recording?stage=after`, sound(1), { company: BUILDER })).status).toBe(201);
    expect((await t.as(P.electrician, 'POST', `/v1/issues/${id}/close`, { outcome: 'fixed' }, BUILDER)).status).toBe(200);
    expect((await t.as(P.worker, 'GET', `/v1/issues/${id}`)).json.recordings.map((r: any) => r.stage)).toEqual(['before', 'after']);
  });
});

describe('removing', () => {
  it('takes the words and the file with it, stops the queue, and the log never holds what was said', async () => {
    const { id, rec } = await spoken();
    await t.as(P.worker, 'PATCH', `/v1/recordings/${rec}`, { words: 'PRIVATE-WORDS' });
    const url = (await read(id)).recording.url;
    const key = (await t.owner(`select object_key from recordings where id = $1`, [rec]))[0].object_key;
    await t.as(P.worker, 'DELETE', `/v1/notes/${id}`);
    expect((await t.app.inject({ method: 'GET', url })).statusCode).toBe(404);
    expect((await t.owner(`select words from recordings where id = $1`, [rec]))[0].words).toBe('');
    await expect(t.deps.storage.getFile(key)).rejects.toThrow();
    const log = await t.as(P.manager, 'GET', '/v1/admin/audit?limit=500');
    expect(log.body).toContain('voice.edit');
    expect(log.body).not.toContain('PRIVATE-WORDS');
    const waiting = await note(); await send(P.worker, waiting); await t.as(P.worker, 'DELETE', `/v1/notes/${waiting}`);
    expect(await runOneSpeechJob(t.deps)).toBe(false);
  });
});
