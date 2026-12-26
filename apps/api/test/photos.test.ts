import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { CreateBucketCommand, DeleteBucketCommand, DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signQuery } from '../src/services/sign.js';
import { BUILDER, OWNER_URL, P, SPARKS, issueBody, makeApp, multipart, noteBody, png, tokenFor, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string;
beforeAll(async () => { t = await makeApp('photos'); harbour = await t.site('Harbour Lane Apartments'); });
afterAll(() => t.close());
// Built from two parts so that no virus scanner complains about this source file.
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD', 'ANTIVIRUS-TEST-FILE!$H+H*'].join('-');
const withGps = () => sharp({ create: { width: 64, height: 48, channels: 3, background: '#4488cc' } })
  .withExif({ IFD0: { Copyright: 'secret-owner', Make: 'TestCam' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '36/1 50/1 55/1', GPSLongitudeRef: 'E', GPSLongitude: '174/1 45/1 50/1' } }).jpeg().toBuffer();

describe.each([
  ['note', '/v1/notes', 'note_id', () => noteBody(harbour)],
  ['issue', '/v1/issues', 'issue_id', () => issueBody(harbour)],
] as const)('photos on a %s', (kind, base, column, body) => {
  const make = async () => (await t.as(P.worker, 'POST', base, body())).json[kind].id as string;
  const stored = async (id: string) => t.owner(`select * from photos where ${column} = $1`, [id]);

  it('loses camera details and location before it is stored', async () => {
    expect((await sharp(await withGps()).metadata()).exif!.toString('latin1')).toContain('secret-owner');
    const id = await make();
    expect((await t.upload(P.worker, `${base}/${id}/photos`, await withGps())).status).toBe(201);
    const [row] = await stored(id);
    expect(row.object_key).toMatch(new RegExp(`^companies/${BUILDER}/${kind}s/${id}/[0-9a-f-]{36}\\.jpg$`));
    const bytes = await t.deps.storage.getFile(row.object_key);
    expect((await sharp(bytes).metadata()).exif).toBeUndefined();
    expect(bytes.toString('latin1')).not.toMatch(/secret-owner|TestCam/);
  });
  it('a virus is refused and nothing is stored', async () => {
    const id = await make();
    const r = await t.upload(P.worker, `${base}/${id}/photos`, Buffer.from(EICAR));
    expect([r.status, r.json.error]).toEqual([422, 'malware_detected']);
    expect(await stored(id)).toEqual([]);
    expect((await t.owner(`select metadata from audit_log where action = 'photo.rejected' and target_id = $1`, [id]))[0].metadata.reason).toBe('malware');
  });
  it('sending the same photo again stores it once; five at most, even all at once', async () => {
    const id = await make();
    const same = { fields: { clientPhotoId: randomUUID() } };
    const a = await t.upload(P.worker, `${base}/${id}/photos`, await png(), same);
    const b = await t.upload(P.worker, `${base}/${id}/photos`, await png(), same);
    expect([a.status, b.status, b.json.id]).toEqual([201, 200, a.json.id]);
    const img = await png();
    const rs = await Promise.all(Array.from({ length: 8 }, () => t.upload(P.worker, `${base}/${id}/photos`, img, { fields: { clientPhotoId: "'; drop table photos;--" } })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 409, 409, 409, 409]);
    expect(await stored(id)).toHaveLength(5);
  });
  it('only the person who made it can add to it (a supervisor may add to an issue)', async () => {
    const id = await make();
    expect((await t.upload(P.mei, `${base}/${id}/photos`, await png())).status).toBe(kind === 'note' ? 403 : 404);
    expect((await t.upload(P.supervisor, `${base}/${id}/photos`, await png())).status).toBe(kind === 'note' ? 403 : 201);
    expect((await t.upload(P.electrician, `${base}/${id}/photos`, await png(), { company: SPARKS })).status).toBe(404);
  });
});

describe('bad files', () => {
  it('wrong types, broken uploads, huge pictures and huge files get a clear 4xx', async () => {
    const id = (await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour))).json.note.id;
    const url = `/v1/notes/${id}/photos`;
    for (const bytes of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<html></html>', '%PDF-1.4\n%%EOF', 'just text']) expect((await t.upload(P.worker, url, Buffer.from(bytes))).status, bytes).toBe(415);
    expect((await t.upload(P.worker, url, await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).gif().toBuffer())).status).toBe(415);
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#000' } }).png({ compressionLevel: 9 }).toBuffer();
    expect((await t.upload(P.worker, url, bomb)).status).toBe(415);
    expect((await t.upload(P.worker, url, Buffer.alloc(10 * 1024 * 1024 + 1024, 1))).status).toBe(413);
    const m = multipart(await png());
    const cut = await t.app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${tokenFor(P.worker)}`, ...m.headers }, payload: m.payload.subarray(0, m.payload.length - 60) });
    expect([cut.statusCode, JSON.parse(cut.body).error]).toEqual([400, 'malformed_upload']);
    expect((await t.upload(P.worker, url, await png(), { name: `../../${'a'.repeat(2000)}.png` })).status).toBe(201);
  });
});

describe('photo links', () => {
  it('work without signing in, but only for that photo, company and time', async () => {
    const id = (await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour))).json.note.id;
    const photo = (await t.upload(P.worker, `/v1/notes/${id}/photos`, await png())).json.id;
    const url: string = (await t.as(P.worker, 'GET', `/v1/notes/${id}`)).json.photos[0].url;
    const get = async (u: string) => (await t.app.inject({ method: 'GET', url: u })).statusCode;
    expect(await get(url)).toBe(200);
    expect(await get(url.replace(photo, randomUUID()))).toBe(403);
    expect(await get(url.replace(/t=[0-9a-f-]+/, `t=${SPARKS}`))).toBe(403);
    expect(await get(url.replace(/exp=\d+/, 'exp=1'))).toBe(403);
    expect(await get(url.replace(/exp=\d+/, 'exp=9999999999'))).toBe(403);
    expect(await get(url.replace(/sig=.{6}/, 'sig=AAAAAA'))).toBe(403);
    expect(await get(`/v1/photos/${photo}/raw?t=x&exp=y&sig=z`)).toBe(400);
    const exp = Math.floor(Date.now() / 1000) + 300; // even a correctly signed link for another company finds nothing
    expect(await get(`/v1/photos/${photo}/raw?t=${SPARKS}&exp=${exp}&sig=${signQuery(t.deps.config.SIGNING_SECRET, `${photo}.${SPARKS}.${exp}`)}`)).toBe(404);
  });
});

describe('cleaning up', () => {
  it('photos:gc lists stray files, deletes only with --apply, and never touches a used one', async () => {
    const c = t.deps.config;
    const Bucket = `barrow-gc-${randomUUID().slice(0, 8)}`;
    const s3 = new S3Client({ endpoint: c.S3_ENDPOINT, region: c.S3_REGION, forcePathStyle: true, credentials: { accessKeyId: c.S3_ACCESS_KEY, secretAccessKey: c.S3_SECRET_KEY } });
    const keys = async () => ((await s3.send(new ListObjectsV2Command({ Bucket }))).Contents ?? []).map((o) => o.Key!);
    const gc = (...args: string[]) => execFileSync('node_modules/.bin/tsx', ['src/cli/photos-gc.ts', ...args], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, DATABASE_OWNER_URL: `${OWNER_URL}/${t.db}`, PHOTOS_BUCKET: Bucket } });
    await s3.send(new CreateBucketCommand({ Bucket }));
    try {
      const used = (await t.owner('select object_key from photos limit 1'))[0].object_key;
      for (const Key of [used, 'companies/x/notes/y/stray.jpg']) await s3.send(new PutObjectCommand({ Bucket, Key, Body: 'x' }));
      expect(gc()).toContain('0 orphans'); // too new to judge
      expect(gc('--min-age-minutes=0')).toContain('1 orphans');
      expect(await keys()).toHaveLength(2);
      gc('--min-age-minutes=0', '--apply');
      expect(await keys()).toEqual([used]);
    } finally {
      for (const Key of await keys()) await s3.send(new DeleteObjectCommand({ Bucket, Key }));
      await s3.send(new DeleteBucketCommand({ Bucket }));
    }
  });
});
