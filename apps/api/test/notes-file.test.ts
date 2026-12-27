import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readNotes } from '../src/family/notes.js';
import { BUILDER, P, SPARKS, makeApp, noteBody, png, type TestApp } from './helpers.js';

let t: TestApp; let harbour: string;
beforeAll(async () => { t = await makeApp('notesfile'); harbour = await t.site('Harbour Lane Apartments'); });
afterAll(() => t.close());
const add = async (who = P.worker, over: Record<string, unknown> = {}) => (await t.as(who, 'POST', '/v1/notes', noteBody(harbour, over), BUILDER)).json.note;
const save = (who: typeof P.worker, noteIds: string[], more: Record<string, unknown> = {}, company = BUILDER) => t.as(who, 'POST', '/v1/notes/file', { noteIds, ...more }, company);
const read = (body: string) => { const r = readNotes(body); if (r.problem) throw new Error(r.problem.text); return r; };
const logged = (id: string) => t.owner(`select actor_name, metadata from audit_log where action = 'note.to_file' and target_id = $1`, [id]);
/** A recording without the speech service: the row, and a real MP3 of the sample voices in storage. */
const speak = async (noteId: string, words: string, by: string | null = null) => {
  const sound = readFileSync(new URL('../../../infra/seed/voice/rail.mp3', import.meta.url)); const key = `companies/${BUILDER}/notes/${noteId}/v.mp3`;
  await t.deps.storage.putFile(key, sound, 'audio/mpeg');
  await t.owner(`insert into recordings (company_id, note_id, stage, uploaded_by, client_recording_id, object_key, size_bytes, seconds, sha256, state, words, words_edited_by) values ($1, $2, 'before', $3, gen_random_uuid(), $4, $5, 6, 'x', $6, $7, $8)`,
    [BUILDER, noteId, P.worker.id, key, sound.length, words ? 'ready' : 'waiting', words, by]);
};

describe('notes as a file for another app', () => {
  it('holds words, place, person, day and photos, and nothing about the position', async () => {
    const area = (await t.owner(`select id, name from areas where site_id = $1 order by position limit 1`, [harbour]))[0];
    const n = await add(P.worker, { text: 'Bathroom wall has water damage', areaId: area.id, lat: -36.84, lng: 174.76 });
    await t.upload(P.worker, `/v1/notes/${n.id}/photos`, await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#a86' } }).jpeg().toBuffer());
    const r = await save(P.worker, [n.id]);
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toContain('attachment');
    const f = read(r.body);
    expect(f.notes).toHaveLength(1);
    expect(f.notes[0]).toMatchObject({ from: { app: 'barrow', kind: 'note', id: n.id }, text: 'Bathroom wall has water damage', place: area.name, site: 'Harbour Lane Apartments', person: P.worker.name, day: '2026-03-14', voice: null });
    expect(r.body).not.toMatch(/36\.84|174\.76|@barrow\.test|"lat"/);
    const photo = await sharp(Buffer.from(f.files.get(f.notes[0].photos[0])!.bytes)).metadata();
    expect([photo.format, photo.width, photo.height, photo.exif]).toEqual(['jpeg', 2000, 1000, undefined]);
  });
  it('the words of a voice note go along; the sound only when the person asks', async () => {
    const n = await add(P.worker, { text: '', hasVoice: true }); await speak(n.id, 'The rail is loose.');
    const without = read((await save(P.worker, [n.id])).body); expect(without.files.size).toBe(0);
    expect(without.notes[0].voice).toEqual({ words: 'The rail is loose.', checked: false, seconds: 6, sound: null });
    const withIt = read((await save(P.worker, [n.id], { withSound: true })).body); expect(withIt.files.get(withIt.notes[0].voice!.sound!)!.type).toBe('audio/mpeg');
    const log = await logged(n.id); expect(log.map((l) => l.metadata.sound)).toEqual([false, true]);
  });
  it('a voice note with no words yet is refused, until its sound goes along', async () => {
    const n = await add(P.worker, { text: '', hasVoice: true }); await speak(n.id, '');
    expect((await save(P.worker, [n.id])).json.error).toBe('no_words_yet'); expect(await logged(n.id)).toHaveLength(0);
    expect((await save(P.worker, [n.id], { withSound: true })).status).toBe(200);
  });
  it('your own notes, or all notes for a supervisor; one that you may not take stops the whole file', async () => {
    const [mine, other] = [await add(P.worker), await add(P.omar)];
    expect((await save(P.worker, [mine.id])).status).toBe(200); expect((await save(P.worker, [mine.id, other.id])).status).toBe(403);
    for (const who of [P.supervisor, P.manager]) expect(read((await save(who, [mine.id, other.id])).body).notes.map((n) => n.person).sort(), who.name).toEqual([P.omar.name, P.worker.name].sort());
    expect(await logged(other.id)).toHaveLength(2);
  });
  it('a note of another company, a hidden note and a removed note are not found', async () => {
    const crew = await add(P.worker, { visibility: 'crew' }), gone = await add(P.worker); await t.as(P.worker, 'DELETE', `/v1/notes/${gone.id}`);
    expect((await save(P.electrician, [crew.id])).status).toBe(404); expect((await save(P.electrician, [crew.id], {}, SPARKS)).status).toBe(404); expect((await save(P.worker, [gone.id])).status).toBe(404);
    expect((await save(P.pending, [crew.id])).status).toBeGreaterThanOrEqual(403); expect(await logged(crew.id)).toHaveLength(0);
    expect((await save(P.worker, [crew.id])).status).toBe(200); expect((await logged(crew.id))[0].metadata.crewOnly).toBe(true);
  });
  it('each note gets one line in the change log, with who, and without the words', async () => {
    const [a, b] = [await add(P.supervisor, { text: 'secret words one' }), await add(P.supervisor)]; await t.upload(P.supervisor, `/v1/notes/${a.id}/photos`, await png());
    await save(P.supervisor, [a.id, b.id]); const [line] = await logged(a.id);
    expect(line).toEqual({ actor_name: P.supervisor.name, metadata: { photos: 1, sound: false, crewOnly: false, notesInFile: 2 } }); expect(await logged(b.id)).toHaveLength(1);
    expect((await t.as(P.manager, 'GET', '/v1/admin/audit/verify', undefined, BUILDER)).json.ok).toBe(true);
  });
  it('asks for one to twenty different notes', async () => {
    const n = await add(); for (const ids of [[], [n.id, n.id], ['x'], Array.from({ length: 21 }, () => crypto.randomUUID())]) expect((await save(P.worker, ids)).status).toBe(400);
  });
});

describe('the shared cases', () => {
  const book = JSON.parse(readFileSync(new URL('./family/notes-cases.json', import.meta.url), 'utf8')) as { cases: { name: string; file: unknown; refused?: string }[] };
  it.each(book.cases)('$name', (c) => { expect(readNotes(JSON.stringify(c.file)).problem?.code).toBe(c.refused); });
});
