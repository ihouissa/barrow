import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FILE_LIMITS } from '@barrow/shared';
import { signQuery } from '../src/services/sign.js';
import { BUILDER, P, SPARKS, makeApp, noteBody, png, sound, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string; let dir: string; let mp4: Buffer; let hevc: Buffer;
/** A real video made on the spot, with the position and phone name that phones write. */
const film = (name: string, seconds: number, args: string[]) => {
  const f = join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=320x240:rate=10:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=duration=${seconds}`, ...args, '-metadata', 'location=+36.8485+174.7633/', '-metadata', 'com.apple.quicktime.location.ISO6709=+36.8485+174.7633/', '-metadata', 'com.apple.quicktime.model=SecretPhone', '-movflags', 'use_metadata_tags', f]);
  return readFileSync(f);
};
beforeAll(async () => {
  t = await makeApp('files'); harbour = await t.site('Harbour Lane Apartments'); dir = mkdtempSync(join(tmpdir(), 'barrow-test-'));
  mp4 = film('a.mp4', 2, ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']);
  hevc = film('b.mov', 1, ['-c:v', 'libx265', '-x265-params', 'log-level=error', '-tag:v', 'hvc1', '-c:a', 'aac']);
});
afterAll(async () => { rmSync(dir, { recursive: true, force: true }); await t.close(); });

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
const office = (names: string[]) => Buffer.from(zipSync(Object.fromEntries(names.map((n) => [n, strToU8('<x/>')]))));
const make = async (over = {}) => (await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, over))).json.note.id as string;
const add = (id: string, file: Buffer, o: Parameters<TestApp['upload']>[3] = {}, who = P.worker) => t.upload(who, `/v1/notes/${id}/files`, file, { name: 'IMG_1.mov', type: 'video/quicktime', ...o });
const get = (url: string, headers = {}) => t.app.inject({ method: 'GET', url, headers });
const probe = (b: Buffer) => { const f = join(dir, randomUUID()); writeFileSync(f, b); return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], { encoding: 'utf8' })); };

describe('evidence on a note that is already saved', () => {
  it('a video loses its position and phone name, gets a picture, and shows on the note', async () => {
    expect(mp4.toString('latin1')).toMatch(/174\.7633[\s\S]*SecretPhone|SecretPhone[\s\S]*174\.7633/);
    const id = await make();
    const r = await add(id, mp4);
    expect(r.status, r.body).toBe(201);
    expect(r.json).toMatchObject({ kind: 'video', name: 'IMG_1.mp4' });
    const note = (await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json;
    expect(note.files).toHaveLength(1);
    expect(note.files[0].seconds).toBeGreaterThan(1.5);
    const v = await get(note.files[0].url);
    expect([v.statusCode, v.headers['content-type'], v.headers['x-content-type-options']]).toEqual([200, 'video/mp4', 'nosniff']);
    expect(v.rawPayload.toString('latin1')).not.toMatch(/174\.7633|SecretPhone/);
    const still = await get(note.files[0].posterUrl);
    expect([still.statusCode, still.headers['content-type'], still.rawPayload.readUInt16BE(0)]).toEqual([200, 'image/jpeg', 0xffd8]);
  });
  it('an iPhone video (HEVC) becomes one that every browser plays', async () => {
    const id = await make();
    expect((await add(id, hevc)).status).toBe(201);
    const f = (await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json.files[0];
    expect(probe((await get(f.url)).rawPayload).streams.map((s: any) => s.codec_name).sort()).toEqual(['aac', 'h264']);
  });
  it('PDF, Word and Excel are kept as they are and always download', async () => {
    const id = await make();
    const send = [[PDF, 'Permit "A" <b>.pdf', 'Permit A b.pdf'], [office(['[Content_Types].xml', 'word/document.xml']), '../../../etc/plan.docx', 'plan.docx'], [office(['[Content_Types].xml', 'xl/workbook.xml']), 'x'.repeat(400), `${'x'.repeat(100)}.xlsx`]] as const;
    for (const [bytes, name] of send) expect((await add(id, bytes, { name: name.replace(/"/g, '%22'), type: 'application/pdf' })).status).toBe(201);
    const files = (await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json.files;
    expect(files.map((f: any) => f.kind)).toEqual(['document', 'document', 'document']);
    expect(files.slice(1).map((f: any) => f.name)).toEqual([send[1][2], send[2][2]]);
    expect(files[0].name).not.toMatch(/["<>/\\]/);
    const r = await get(files[0].url);
    expect(r.headers['content-disposition']).toMatch(/^attachment;/);
    expect(r.rawPayload.equals(PDF)).toBe(true);
  });
  it('web pages, scripts, Office files with macros, sound and broken videos are refused', async () => {
    const id = await make();
    for (const bytes of [Buffer.from('<html><script>alert(1)</script></html>'), Buffer.from('MZ\x90 program'), await png(), sound(1), office(['[Content_Types].xml', 'word/document.xml', 'word/vbaProject.bin']), office(['any.txt']), mp4.subarray(0, 400), Buffer.alloc(0)]) expect((await add(id, bytes)).status).toBe(415);
    expect((await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json.files).toEqual([]);
  });
  it('a virus is refused and written in the change log', async () => {
    const id = await make();
    const r = await add(id, Buffer.from(['X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD', 'ANTIVIRUS-TEST-FILE!$H+H*'].join('-')));
    expect([r.status, r.json.error]).toEqual([422, 'malware_detected']);
    expect(await t.owner(`select 1 from audit_log where action = 'file.rejected' and target_id = $1`, [id])).toHaveLength(1);
  });
  it('sending the same file again stores it once; five at most, even all at once', async () => {
    const id = await make();
    const same = { fields: { clientFileId: randomUUID() } };
    const [a, b] = [await add(id, PDF, same), await add(id, PDF, same)];
    expect([a.status, b.status, b.json.id]).toEqual([201, 200, a.json.id]);
    const rs = await Promise.all(Array.from({ length: 7 }, () => add(id, PDF)));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 409, 409, 409]);
    expect((await add(id, PDF, same)).status).toBe(200); // a repeat is fine, also when the note is full
  });
  it('a file over the limit gets a clear answer, and one just under it goes through the virus check', async () => {
    const id = await make();
    expect((await add(id, Buffer.alloc(FILE_LIMITS.maxBytes + 1024, 1))).status).toBe(413);
    const big = Buffer.alloc(FILE_LIMITS.maxBytes - 1024, 32);
    PDF.copy(big);
    expect((await add(id, big)).status).toBe(201);
  }, 60_000);
});

describe('who may do what', () => {
  it('only the writer adds; other companies find nothing; crew-only stays with the crew', async () => {
    const id = await make({ visibility: 'crew' });
    expect((await add(id, PDF, {}, P.mei)).status).toBe(403);
    expect((await add(id, PDF, {}, P.supervisor)).status).toBe(403);
    expect((await add(id, PDF, { company: SPARKS }, P.electrician)).status).toBe(404);
    expect((await add(id, PDF)).status).toBe(201);
    expect((await t.as(P.mei, 'GET', `/v1/notes/${id}`)).json.files).toHaveLength(1);
    expect((await t.as(P.scaffolder, 'GET', `/v1/notes/${id}`, undefined, BUILDER)).status).toBe(404);
  });
  it('links work only for that file, company and time, and a photo link opens no file', async () => {
    const id = await make();
    await add(id, mp4);
    const { url } = (await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json.files[0];
    const file = /files\/([^/]+)/.exec(url)![1]!; const [, company, exp] = /t=([^&]+)&exp=(\d+)/.exec(url)!;
    const code = async (u: string) => (await get(u)).statusCode;
    expect(await code(url.replace(/exp=\d+/, 'exp=1'))).toBe(403);
    expect(await code(url.replace(file, randomUUID()))).toBe(403);
    expect(await code(url.replace(/t=[0-9a-f-]+/, `t=${SPARKS}`))).toBe(403);
    expect(await code(url.replace(/sig=.*/, `sig=${signQuery(t.deps.config.SIGNING_SECRET, `${file}.${company}.${exp}`)}`))).toBe(403);
    const far = signQuery(t.deps.config.SIGNING_SECRET, `file.${file}.${SPARKS}.${exp}`);
    expect(await code(`/v1/files/${file}/raw?t=${SPARKS}&exp=${exp}&sig=${far}`)).toBe(404);
  });
  it('a video can be asked for in parts, which phones need to play and jump', async () => {
    const id = await make();
    await add(id, mp4);
    const { url, bytes } = (await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json.files[0];
    const all = (await get(url)).rawPayload;
    expect(all).toHaveLength(bytes);
    const part = await get(url, { range: 'bytes=10-19' });
    expect([part.statusCode, part.headers['content-range'], part.rawPayload.equals(all.subarray(10, 20))]).toEqual([206, `bytes 10-19/${bytes}`, true]);
    expect((await get(url, { range: 'bytes=-5' })).rawPayload.equals(all.subarray(-5))).toBe(true);
    expect((await get(url, { range: `bytes=${bytes}-` })).statusCode).toBe(416);
  });
});

it('files come along to an issue as copies, and are deleted with the note', async () => {
  const id = await make();
  await add(id, mp4); await add(id, PDF, { name: 'permit.pdf' });
  const before = await t.owner('select object_key, poster_key from files where note_id = $1', [id]);
  const { issueId } = (await t.as(P.supervisor, 'POST', `/v1/notes/${id}/issue`, { kind: 'hazard' })).json;
  expect((await t.as(P.worker, 'DELETE', `/v1/notes/${id}`)).status).toBe(200);
  for (const k of before.flatMap((r: any) => [r.object_key, r.poster_key].filter(Boolean))) await expect(t.deps.storage.getFile(k)).rejects.toThrow();
  const files = (await t.as(P.supervisor, 'GET', `/v1/issues/${issueId}`)).json.files;
  expect(files.map((f: any) => f.kind)).toEqual(['video', 'document']);
  for (const f of files) expect((await get(f.url)).statusCode).toBe(200);
  expect((await get(files[0].posterUrl)).statusCode).toBe(200);
});
