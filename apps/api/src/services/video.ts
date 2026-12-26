import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILE_LIMITS } from '@barrow/shared';
import { AppError } from '../errors.js';

/** The formats phones and browsers really record, by their first bytes. */
export function videoContainer(b: Buffer): 'mov' | 'matroska' | null {
  if (b.length < 12) return null;
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'mov'; // mp4 and mov
  if (b.readUInt32BE(0) === 0x1a45dfa3) return 'matroska'; // webm
  return null;
}

const broken = () => new AppError(415, 'invalid_video', 'Not a readable video');
function run(bin: 'ffmpeg' | 'ffprobe', args: string[], seconds: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-v', 'error', ...args], { stdio: ['ignore', 'pipe', 'ignore'], timeout: seconds * 1000, killSignal: 'SIGKILL' });
    const out: Buffer[] = [];
    p.stdout!.on('data', (c: Buffer) => out.push(c));
    p.on('error', () => reject(new AppError(503, 'video_unavailable', 'Videos cannot be handled right now')));
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out).toString('utf8')) : reject(broken())));
  });
}

/** One video at a time, apart from the line for voice notes: a long video never holds up what somebody said. */
let line: Promise<unknown> = Promise.resolve();
const inLine = <T>(fn: () => Promise<T>): Promise<T> => { const next = line.then(fn, fn); line = next.catch(() => undefined); return next; };

export interface CleanVideo { data: Buffer; poster: Buffer; seconds: number; sha256: string }

/**
 * Write any phone video again as a plain MP4 that every browser plays while it loads.
 * Only the picture and the first sound track survive: no position, device name or date. H.264 is copied as it is, which is quick; anything else (HEVC from an iPhone) is made into H.264.
 */
export const normaliseVideo = (input: Buffer): Promise<CleanVideo> => inLine(async () => {
  const format = videoContainer(input);
  if (!format) throw broken();
  const dir = await mkdtemp(join(tmpdir(), 'barrow-video-'));
  try {
    // The names are ours and the reader is fixed, so the video cannot point at another file or address.
    const [src, dst, still] = [join(dir, randomUUID()), join(dir, 'out.mp4'), join(dir, 'still.jpg')];
    await writeFile(src, input, { mode: 0o600 });
    const read = ['-protocol_whitelist', 'file', '-f', format];
    const info = JSON.parse(await run('ffprobe', [...read, '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height:format=duration', '-of', 'json', src], 20)) as { streams?: { codec_type: string; codec_name: string; pix_fmt?: string; width?: number; height?: number }[] };
    const picture = info.streams?.find((s) => s.codec_type === 'video');
    if (!picture?.width || !picture.height) throw broken();
    if (picture.width * picture.height > 4096 * 2304) throw new AppError(415, 'video_too_big', 'Videos are limited to 4K');
    const small = Math.max(picture.width, picture.height) <= 1920;
    const plain = picture.codec_name === 'h264' && picture.pix_fmt === 'yuv420p' && small;
    await run('ffmpeg', ['-nostdin', '-threads', '2', ...read, '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1', '-t', String(FILE_LIMITS.maxVideoSeconds + 5),
      ...(plain ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2"]),
      '-c:a', 'aac', '-b:a', '96k', '-ac', '1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', '-f', 'mp4', dst], 240);
    const seconds = Number((await run('ffprobe', ['-f', 'mov', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst], 20)).trim());
    if (!(seconds > 0)) throw broken();
    if (seconds > FILE_LIMITS.maxVideoSeconds + 2) throw new AppError(422, 'video_too_long', `Videos are limited to ${FILE_LIMITS.maxVideoSeconds / 60} minutes`);
    await run('ffmpeg', ['-nostdin', '-threads', '1', '-f', 'mov', '-ss', String(Math.min(0.5, seconds / 2)), '-i', dst, '-frames:v', '1', '-vf', "scale='min(960,iw)':-2", '-q:v', '5', '-f', 'image2', still], 30);
    const data = await readFile(dst);
    return { data, poster: await readFile(still), seconds: Math.round(seconds * 10) / 10, sha256: createHash('sha256').update(data).digest('hex') };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
