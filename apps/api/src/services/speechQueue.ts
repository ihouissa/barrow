import { sql } from 'kysely';
import type { Deps } from '../deps.js';
import { withContext } from '../db.js';
import { toWhisperWav } from './audio.js';
import { audienceOf } from './recordings.js';
import { SpeechServiceAway } from './speech.js';

const PLATFORM = { userId: null, companyId: null, role: null, platform: true };
/** Seconds to wait after each failed try. After the last one we stop, and people can ask again by hand. */
export const RETRY_AFTER = [15, 60, 300, 1800];
const LEASE_MINUTES = 12;

/**
 * Take the oldest waiting recording and write it down. Returns false when there is nothing to do.
 * The queue is the recordings table itself, so it survives restarts. Only one recording is worked on at a time, also with several API servers:
 * a job is "leased", and a lease left behind by a crash runs out and the job is tried again.
 */
export async function runOneSpeechJob(deps: Deps): Promise<boolean> {
  const { db, storage, transcriber, hub, log } = deps;
  const job = await withContext(db, PLATFORM, async (trx) => {
    await sql`select pg_advisory_xact_lock(hashtextextended('speech-queue', 0))`.execute(trx);
    await sql`update recordings set state = 'failed', error = 'gave up after a crash', lease_until = null where state = 'working' and lease_until < now() and attempts > ${RETRY_AFTER.length}`.execute(trx);
    return (await sql<any>`update recordings set state = 'working', attempts = attempts + 1, lease_until = now() + ${LEASE_MINUTES} * interval '1 minute' where id = (
        select id from recordings where removed_at is null and ((state = 'waiting' and next_try_at <= now()) or (state = 'working' and lease_until < now()))
          and not exists (select 1 from recordings where state = 'working' and lease_until >= now() and removed_at is null)
        order by created_at limit 1) returning *`.execute(trx)).rows[0];
  });
  if (!job) return false;

  const finish = async (set: { state: string; words?: string; language?: string | null; error?: string | null; again?: number; free?: boolean }) => {
    const tell = await withContext(db, PLATFORM, async (trx) => {
      // Somebody may have removed the note or typed the words while we listened: a person's words always win.
      const r = (await sql<any>`update recordings set state = ${set.state}, lease_until = null, error = ${set.error ?? null}, language = coalesce(${set.language ?? null}, language),
          words = case when words_edited_at is null then ${set.words ?? ''} else words end, attempts = attempts - ${set.free ? 1 : 0}, next_try_at = now() + ${set.again ?? 0} * interval '1 second'
        where id = ${job.id} and removed_at is null returning *`.execute(trx)).rows[0];
      return r ? audienceOf(trx, r) : null;
    });
    tell?.(hub);
  };
  try {
    const heard = await transcriber.transcribe(await toWhisperWav(await storage.getFile(job.object_key)));
    await finish(heard.words ? { state: 'ready', words: heard.words, language: heard.language } : { state: 'silent' });
  } catch (e) {
    const message = (e as Error).message.slice(0, 300);
    if (e instanceof SpeechServiceAway) await finish({ state: 'waiting', again: 20, free: true, error: message }); // not the recording's fault: this try does not count
    else {
      const wait = RETRY_AFTER[job.attempts - 1];
      log.warn(`speech: try ${job.attempts} failed for ${job.id}: ${message}`);
      await finish(wait === undefined ? { state: 'failed', error: message } : { state: 'waiting', again: wait, error: message });
    }
  }
  return true;
}

/** Look for work every few seconds, and at once when a recording arrives. Returns a stop function. */
export function startSpeechQueue(deps: Deps, everyMs = 3000): () => void {
  let busy = false;
  let again = false;
  const look = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do { again = false; while (await runOneSpeechJob(deps)) { /* next */ } } while (again);
    } catch (e) {
      deps.log.warn(`speech queue: ${(e as Error).message}`);
    } finally {
      busy = false;
    }
  };
  deps.wakeSpeech = () => void look();
  const t = setInterval(() => void look(), everyMs);
  t.unref();
  return () => clearInterval(t);
}
