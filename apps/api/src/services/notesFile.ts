import { sql } from 'kysely';
import sharp from 'sharp';
import { NOTES_FILE_LIMITS } from '@barrow/shared';
import type { Trx } from '../db.js';
import { AppError, conflict } from '../errors.js';
import { writeNotes, type SharedNote } from '../family/notes.js';
import type { Storage } from './storage.js';

interface Media { id: string; note_id: string; object_key: string }
export interface NoteForFile {
  id: string; text: string; note_date: string; site_name: string; area_name: string | null; author_user_id: string; author_name: string; author_employer: string | null; visibility: string;
  photos: Media[];
  recording: (Media & { words: string; words_edited_by: string | null; seconds: number }) | null;
}

/** The chosen notes, in the order they were made. Row-level security leaves out what this person may not see. */
export async function notesForFile(trx: Trx, companyId: string, ids: string[]): Promise<NoteForFile[]> {
  const chosen = sql.join(ids.map((id) => sql`${id}::uuid`));
  const notes = (await sql<any>`select n.id, n.text, n.note_date, n.author_user_id, n.author_name, n.author_employer, n.visibility, s.name as site_name, a.name as area_name
    from notes n join sites s on s.id = n.site_id left join areas a on a.id = n.area_id
    where n.company_id = ${companyId} and n.removed_at is null and n.id in (${chosen}) order by n.note_date, n.client_created_at`.execute(trx)).rows;
  const photos = (await sql<Media>`select id, note_id, object_key from photos where note_id in (${chosen}) and removed_at is null order by created_at`.execute(trx)).rows;
  const voice = (await sql<any>`select id, note_id, object_key, words, words_edited_by, seconds from recordings where note_id in (${chosen}) and removed_at is null`.execute(trx)).rows;
  return notes.map((n) => ({ ...n, photos: photos.filter((p) => p.note_id === n.id), recording: voice.find((v) => v.note_id === n.id) ?? null }));
}

/**
 * One file for another app of All Hands Build (family/notes.md). It never holds a position, a video or a document.
 * Photos are made smaller: large enough to see the damage, small enough to pass on.
 */
export async function buildNotesFile(storage: Storage, notes: NoteForFile[], withSound: boolean): Promise<string> {
  const files: { id: string; type: string; bytes: Uint8Array }[] = [];
  let bytes = 0;
  const add = (id: string, type: string, data: Buffer) => {
    bytes += data.length;
    if (bytes > NOTES_FILE_LIMITS.maxBytes) throw new AppError(413, 'too_big', 'These notes are too big for one file. Choose fewer notes, or leave out the sound.');
    files.push({ id, type, bytes: new Uint8Array(data) });
    return id;
  };
  const out: SharedNote[] = [];
  for (const n of notes) {
    const words = n.recording?.words ?? '';
    if (!n.text && !words && !n.photos.length && !(n.recording && withSound)) throw conflict('no_words_yet', 'A voice note has no words yet. Wait for the words, or add its sound to the file.');
    const photos: string[] = [];
    for (const p of n.photos) {
      const small = await sharp(await storage.getFile(p.object_key), { limitInputPixels: 60_000_000 }).resize({ width: NOTES_FILE_LIMITS.photoSide, height: NOTES_FILE_LIMITS.photoSide, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 82 }).toBuffer();
      photos.push(add(p.id, 'image/jpeg', small));
    }
    const sound = n.recording && withSound ? add(n.recording.id, 'audio/mpeg', await storage.getFile(n.recording.object_key)) : null;
    out.push({
      from: { app: 'barrow', kind: 'note', id: n.id }, text: n.text, day: n.note_date, place: n.area_name ?? '', site: n.site_name, person: n.author_name, employer: n.author_employer ?? '', photos,
      ...(n.recording ? { voice: { words, checked: !!n.recording.words_edited_by, seconds: n.recording.seconds, sound } } : {}),
    });
  }
  return writeNotes({ app: 'barrow', made: new Date().toISOString(), notes: out, files });
}
