import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { AppError } from '../errors.js';

const FORMATS = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
type Fmt = keyof typeof FORMATS;

export interface CleanImage {
  data: Buffer;
  contentType: string;
  ext: string;
  sha256: string;
}

/**
 * Decode and re-encode the image. Re-encoding with sharp drops EXIF, GPS, XMP and ICC metadata
 * (sharp keeps none unless withMetadata is called). Orientation is baked into the pixels first.
 */
export async function stripAndNormalise(input: Buffer): Promise<CleanImage> {
  let fmt: string | undefined;
  try {
    fmt = (await sharp(input, { limitInputPixels: 60_000_000 }).metadata()).format;
  } catch {
    throw new AppError(415, 'invalid_image', 'File is not a readable image');
  }
  if (!fmt || !(fmt in FORMATS)) throw new AppError(415, 'unsupported_image_type', 'Only JPEG, PNG and WebP images are accepted');
  const f = fmt as Fmt;
  const data = await sharp(input, { limitInputPixels: 60_000_000 }).rotate().toFormat(f, f === 'jpeg' ? { quality: 88 } : {}).toBuffer();
  return { data, contentType: FORMATS[f], ext: f === 'jpeg' ? 'jpg' : f, sha256: createHash('sha256').update(data).digest('hex') };
}
