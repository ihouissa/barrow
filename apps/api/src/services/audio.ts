import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RECORDING_LIMITS } from '@barrow/shared';
import { AppError } from '../errors.js';

/** The formats phones and browsers really record, by their first bytes. The name and type sent by the phone are ignored. */
function container(b: Buffer): 'matroska' | 'mov' | 'ogg' | 'wav' | 'mp3' | null {
  if (b.length < 12) return null;
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'matroska'; // webm: Chrome, Firefox, Android
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'mov'; // mp4, m4a: iPhone, Safari
  if (b.toString('latin1', 0, 4) === 'OggS') return 'ogg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return 'wav';
  if (b.toString('latin1', 0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe6) === 0xe2)) return 'mp3';
  return null;
}

/** One conversion at a time: it keeps a small server usable when a crew comes back into signal together. */
let line: Promise<unknown> = Promise.resolve();
function ffmpeg(args: string[], input?: Buffer): Promise<Buffer> {
  const run = () => new Promise<Buffer>((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', ...args], { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], timeout: 60_000, killSignal: 'SIGKILL' });
    const out: Buffer[] = [];
    let err = '';
    p.stdout!.on('data', (c: Buffer) => out.push(c));
    p.stderr!.on('data', (c: Buffer) => { if (err.length < 2000) err += c; });
    p.on('error', () => reject(new AppError(503, 'audio_unavailable', 'Recordings cannot be handled right now')));
    // A recording cut off by a phone call or an empty battery ends badly but still holds sound: the caller judges by what came out.
    p.on('close', () => (out.length ? resolve(Buffer.concat(out)) : reject(new AppError(415, 'invalid_audio', `Not a readable recording: ${err.slice(0, 200)}`))));
    if (input) { p.stdin!.on('error', () => undefined); p.stdin!.end(input); }
  });
  const next = line.then(run, run);
  line = next.catch(() => undefined);
  return next;
}

const RATE = 24_000;
export interface CleanAudio { data: Buffer; seconds: number; sha256: string }

/**
 * Read any phone recording and write it again as plain mono MP3, which every browser plays and can jump around in.
 * Only the first sound track survives: no title, position, device name or picture.
 */
export async function normaliseAudio(input: Buffer): Promise<CleanAudio> {
  const format = container(input);
  if (!format) throw new AppError(415, 'unsupported_audio_type', 'This is not a recording that Barrow knows');
  // A file, not a pipe: iPhone recordings may keep their index at the end. The name is ours and the reader is fixed, so the file cannot point anywhere else.
  const file = join(tmpdir(), `barrow-${randomUUID()}`);
  await writeFile(file, input, { mode: 0o600 });
  let pcm: Buffer;
  try {
    pcm = await ffmpeg(['-protocol_whitelist', 'file', '-f', format, '-i', file, '-map', '0:a:0', '-t', String(RECORDING_LIMITS.maxSeconds + 10), '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-']);
  } finally {
    await unlink(file).catch(() => undefined);
  }
  const seconds = pcm.length / 2 / RATE;
  if (seconds < 0.5) throw new AppError(422, 'too_short', 'The recording is empty');
  if (seconds > RECORDING_LIMITS.maxSeconds + 5) throw new AppError(422, 'too_long', `Recordings are limited to ${RECORDING_LIMITS.maxSeconds / 60} minutes`);
  // A fixed bit rate makes every second the same number of bytes, so Safari can jump to any point.
  const data = await ffmpeg(['-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libmp3lame', '-b:a', '64k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], pcm);
  return { data, seconds: Math.round(seconds * 10) / 10, sha256: createHash('sha256').update(data).digest('hex') };
}

/** The form Whisper wants: 16 kHz mono WAV. */
export const toWhisperWav = (mp3: Buffer) => ffmpeg(['-f', 'mp3', '-i', '-', '-ac', '1', '-ar', '16000', '-f', 'wav', '-'], mp3);
