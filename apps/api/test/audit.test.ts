import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { archiveAudit } from '../src/services/archive.js';
import { BUILDER, P, SPARKS, makeApp, noteBody, png, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string;
beforeAll(async () => { t = await makeApp('audit'); harbour = await t.site('Harbour Lane Apartments'); });
afterAll(() => t.close());
const manager = { company: BUILDER, user: P.manager.id, role: 'manager' };

describe('the change log cannot be changed', () => {
  it('update, delete and truncate are refused for the app and for the table owner', async () => {
    for (const q of [`update audit_log set action = 'x'`, 'delete from audit_log', 'truncate audit_log']) {
      await expect(t.withContext(manager, (c) => c.query(q)), q).rejects.toThrow(/permission denied|append-only/);
      await expect(t.owner(q), q).rejects.toThrow(/append-only/);
    }
    expect((await t.owner(`select privilege_type from information_schema.role_table_grants where grantee = 'barrow_app' and table_name = 'audit_log' order by 1`)).map((r) => r.privilege_type)).toEqual(['INSERT', 'SELECT']);
  });
  it('a row cannot be written for another company', async () => {
    await expect(t.withContext(manager, (c) => c.query(`insert into audit_log (company_id, action) values ($1, 'note.create')`, [SPARKS]))).rejects.toThrow(/row-level security/);
  });
});

describe('the chain', () => {
  it('stays whole with many writers at once', async () => {
    await Promise.all(Array.from({ length: 12 }, () => t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour))));
    const rows = await t.owner(`select seq::int, prev_hash, hash from audit_log where chain_key = $1 order by seq`, [BUILDER]);
    expect(rows.length).toBeGreaterThan(12);
    rows.forEach((r, i) => { expect(r.seq).toBe(i + 1); expect(r.prev_hash).toBe(i ? rows[i - 1].hash : '0'.repeat(64)); });
    expect((await t.as(P.manager, 'GET', '/v1/admin/audit/verify')).json).toMatchObject({ ok: true, brokenAtSeq: null });
  });
  it('shows the first row that was tampered with', async () => {
    await t.owner(`alter table audit_log disable trigger audit_no_update`);
    await t.owner(`update audit_log set actor_user_id = gen_random_uuid() where chain_key = $1 and seq = 1`, [SPARKS]);
    await t.owner(`alter table audit_log enable trigger audit_no_update`);
    expect((await t.as(P.electrician, 'GET', '/v1/admin/audit/verify', undefined, SPARKS)).json).toMatchObject({ ok: false, brokenAtSeq: 1 });
    await expect(t.withContext(manager, (c) => c.query(`select * from audit_verify($1)`, [SPARKS]))).rejects.toThrow(/not allowed/);
  });
});

describe('reading and exporting', () => {
  it('names who did what, for managers only, and never holds the words of a note', async () => {
    const n = (await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: 'CONFIDENTIAL-WORDS' }))).json.note;
    await t.as(P.worker, 'PATCH', `/v1/notes/${n.id}`, { text: 'other' });
    const log = await t.as(P.manager, 'GET', '/v1/admin/audit?action=note.create&limit=5');
    expect(log.json[0]).toMatchObject({ action: 'note.create', actorName: P.worker.name, targetId: n.id });
    expect((await t.as(P.manager, 'GET', '/v1/admin/audit?limit=500')).body).not.toContain('CONFIDENTIAL-WORDS');
    for (const url of ['/v1/admin/audit', '/v1/admin/audit.csv', '/v1/admin/export']) expect((await t.as(P.supervisor, 'GET', url)).status, url).toBe(403);
  });
  it('the spreadsheet cannot carry a formula', async () => {
    await t.owner(`update memberships set full_name = '=HYPERLINK("http://bad.test")' where user_id = $1 and company_id = $2`, [P.mei.id, BUILDER]);
    await t.as(P.mei, 'POST', '/v1/notes', noteBody(harbour));
    const csv = (await t.as(P.manager, 'GET', '/v1/admin/audit.csv')).body;
    expect(csv).toContain(`"'=HYPERLINK(""http://bad.test"")"`);
    expect(csv).not.toMatch(/(^|,)"?=HYPER/m);
  });
  it('the full export holds this company\'s data and photos, and nobody else\'s', async () => {
    const n = (await t.as(P.worker, 'POST', '/v1/notes', noteBody(harbour, { text: 'export me' }))).json.note;
    await t.upload(P.worker, `/v1/notes/${n.id}/photos`, await png());
    const files = unzipSync(new Uint8Array((await t.as(P.manager, 'GET', '/v1/admin/export')).raw));
    const names = Object.keys(files);
    expect(names).toEqual(expect.arrayContaining(['notes.json', 'issues.json', 'news.json', 'audit_log.json', 'manifest.json']));
    expect(names.some((f) => f.startsWith('photos/'))).toBe(true);
    expect(strFromU8(files['notes.json']!)).toContain('export me');
    for (const f of names.filter((x) => x.endsWith('.json'))) expect(strFromU8(files[f]!), f).not.toContain(SPARKS);
  });
  it('archives each chain once to storage that cannot be deleted', async () => {
    const first = await archiveAudit(t.deps, { companyId: BUILDER }, 'test', null);
    expect(first.batches).toHaveLength(1);
    expect(first.batches[0]).toMatchObject({ chainKey: BUILDER, fromSeq: 1 });
    const second = await archiveAudit(t.deps, { companyId: BUILDER }, 'test', null);
    expect(second.batches[0]!.fromSeq).toBe(first.batches[0]!.toSeq + 1);
    const { DeleteObjectCommand, ListObjectVersionsCommand, S3Client } = await import('@aws-sdk/client-s3');
    const c = t.deps.config;
    const s3 = new S3Client({ endpoint: c.S3_ENDPOINT, region: c.S3_REGION, forcePathStyle: true, credentials: { accessKeyId: c.S3_ACCESS_KEY, secretAccessKey: c.S3_SECRET_KEY } });
    const v = (await s3.send(new ListObjectVersionsCommand({ Bucket: c.AUDIT_BUCKET, Prefix: first.batches[0]!.objectKey }))).Versions![0]!;
    await expect(s3.send(new DeleteObjectCommand({ Bucket: c.AUDIT_BUCKET, Key: v.Key, VersionId: v.VersionId }))).rejects.toThrow();
  });
});
