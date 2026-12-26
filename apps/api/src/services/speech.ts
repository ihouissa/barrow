import http from 'node:http';
import https from 'node:https';
import { randomUUID } from 'node:crypto';

export interface Heard { words: string; language: string | null }
export interface Transcriber { transcribe(wav: Buffer): Promise<Heard> }
/** The speech service is not running or still loading its model. The recording is fine; try later. */
export class SpeechServiceAway extends Error {}

interface Segment { text: string; no_speech_prob?: number; avg_logprob?: number }
export interface WhisperAnswer { text?: string; detected_language?: string; detected_language_probability?: number; language?: string; segments?: Segment[] }

/** Whole answers that Whisper makes up when nobody speaks. It learned them from the ends of videos. */
const MADE_UP = [
  /^(thanks?|thank you)( (so|very) much)?( for (watching|listening|your (time|attention)))?$/, /^(please )?(like and )?subscribe\b.*$/, /^(bye[ -]?)+$/, /^see you( (in the )?next (time|video|one))?$/, /^you$/, /^(the )?end$/, /^(um|uh|oh|ah|hm+|mm+)$/,
  /\b(subtitles?|captions?|transcription|translated?) (by|provided)\b/, /amara\.org/, /^ترجمة\b/, /اشتركوا في القناة/, /^شكرا (لكم|على المشاهدة|للمشاهدة).*$/, /نانسي قنقر/, /^sous-titr/, /^untertitel/, /^字幕/,
];
const plain = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[\u064B-\u0652]/g, '').replace(/[.,!?…،؟"'“”]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Keep what was said, drop what Whisper invents. The service has already cut out the parts without a voice. Here we also drop
 * sound labels like [Music], parts Whisper itself hardly believes, well-known made-up endings, and one phrase repeated over and over.
 */
export function cleanWords(a: WhisperAnswer): Heard {
  const language = languageCode(a.detected_language ?? a.language);
  const kept: string[] = [];
  let same = 0;
  for (const s of a.segments ?? (a.text ? [{ text: a.text }] : [])) {
    const text = s.text.replace(/[[(（*♪][^\])）*♪]*[\])）*♪]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    if ((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.8) continue;
    if ((s.avg_logprob ?? 0) < -1.3) continue;
    same = kept.length && plain(kept.at(-1)!) === plain(text) ? same + 1 : 0;
    if (same >= 2) continue; // people repeat themselves once or twice, a stuck model for ever
    kept.push(text);
  }
  const joined = kept.join(' ').trim();
  const words = joined.charAt(0).toLocaleUpperCase() + joined.slice(1); // Whisper sometimes forgets
  // Only when it is ALL there is: at the end of real speech, "thank you" was probably said.
  return looped(words) || MADE_UP.some((r) => r.test(plain(words))) ? { words: '', language: null } : { words, language };
}
/** "the the the the ..." : many words, almost all the same. */
function looped(text: string) {
  const w = plain(text).split(' ');
  return w.length >= 12 && new Set(w).size / w.length < 0.2;
}
const LANGUAGES: Record<string, string> = { english: 'en', arabic: 'ar', hindi: 'hi', urdu: 'ur', bengali: 'bn', nepali: 'ne', tagalog: 'tl', chinese: 'zh', spanish: 'es', french: 'fr', german: 'de', portuguese: 'pt', maori: 'mi', samoan: 'sm', punjabi: 'pa', tamil: 'ta', persian: 'fa', turkish: 'tr', russian: 'ru', vietnamese: 'vi', indonesian: 'id' };
const languageCode = (l?: string) => (l ? (LANGUAGES[l.toLowerCase()] ?? (l.length <= 3 ? l.toLowerCase() : null)) : null);

/** Shows Whisper how to write: with capitals and full stops, which it sometimes forgets. It must be in the spoken language, so only English has one. */
const HINT: Record<string, string> = { english: 'Site note. The slab is ready, and we need two more props.' };

const TIMEOUT_MS = 10 * 60_000;

/** One question to a whisper-server. Not fetch: that gives up after five minutes, and a small server may need longer for three minutes of speech. */
function ask(url: string, wav: Buffer, fields: Record<string, string>): Promise<WhisperAnswer> {
  return new Promise((resolve, reject) => {
    const b = `----barrow${randomUUID()}`;
    const head = Object.entries({ response_format: 'verbose_json', temperature: '0.0', ...fields }).map(([k, v]) => `--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join('') + `--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n`;
    const body = Buffer.concat([Buffer.from(head), wav, Buffer.from(`\r\n--${b}--\r\n`)]);
    const target = new URL('/inference', url);
    const req = (target.protocol === 'https:' ? https : http).request(target, { method: 'POST', timeout: TIMEOUT_MS, headers: { 'content-type': `multipart/form-data; boundary=${b}`, 'content-length': body.length } }, (res) => {
      const out: Buffer[] = [];
      res.on('data', (c: Buffer) => out.push(c));
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode === 503) return reject(new SpeechServiceAway('the speech service is still starting'));
        try {
          const answer = JSON.parse(Buffer.concat(out).toString('utf8')) as WhisperAnswer & { error?: string };
          if (res.statusCode !== 200 || answer.error) throw new Error(answer.error ?? `speech service answered ${res.statusCode}`);
          resolve(answer);
        } catch (e) { reject(e as Error); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('speech took too long')));
    req.on('error', (e: NodeJS.ErrnoException) => reject(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH'].includes(e.code ?? '') ? new SpeechServiceAway(`speech service away: ${e.code}`) : e));
    req.end(body);
  });
}

/**
 * Talks to infra/voice. A small model names the language first (about a second). Then the accurate model has to listen only once,
 * which halves its time. When the small one is not sure, or not there, the accurate one decides for itself.
 */
export function createWhisper(url: string, languageUrl = ''): Transcriber {
  return {
    async transcribe(wav) {
      if (!url) throw new SpeechServiceAway('no speech service is set up');
      const guess = languageUrl ? await ask(languageUrl, wav, { language: 'auto', detect_language: 'true' }).catch(() => null) : null;
      const sure = guess?.detected_language && (guess.detected_language_probability ?? 0) > 0.6;
      const language = sure ? guess.detected_language! : 'auto';
      const answer = await ask(url, wav, { language, ...(HINT[language] ? { prompt: HINT[language] } : {}) });
      return cleanWords(sure ? { ...answer, detected_language: guess.detected_language } : answer);
    },
  };
}
