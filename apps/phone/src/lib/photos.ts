import { FILE_LIMITS, PHOTO_LIMITS } from '@barrow/shared';

export type PhotoCheck = { ok: true } | { ok: false; reason: string };
/** Same limits as the API. */
export function checkPhoto(file: { type: string; size: number }, existing: number): PhotoCheck {
  if (existing >= PHOTO_LIMITS.maxPerItem) return { ok: false, reason: `You can add up to ${PHOTO_LIMITS.maxPerItem} photos.` };
  if (!(PHOTO_LIMITS.mimeTypes as readonly string[]).includes(file.type)) return { ok: false, reason: 'Use a JPEG, PNG or WebP photo.' };
  if (file.size === 0) return { ok: false, reason: 'This photo is empty.' };
  if (file.size > PHOTO_LIMITS.maxBytes) return { ok: false, reason: 'This photo is larger than 10 MB.' };
  return { ok: true };
}

/** Videos and documents. The server looks at the content; this only stops what can never pass. */
export function checkFile(file: { name: string; type: string; size: number }): PhotoCheck {
  if (!file.type.startsWith('video/') && !/\.(pdf|docx|xlsx|mp4|mov|webm)$/i.test(file.name)) return { ok: false, reason: 'Use a photo, a video, or a PDF, Word or Excel file.' };
  if (file.size === 0) return { ok: false, reason: 'This file is empty.' };
  if (file.size > FILE_LIMITS.maxBytes) return { ok: false, reason: `This is larger than ${FILE_LIMITS.maxBytes / 1024 / 1024} MB. Record a shorter video.` };
  return { ok: true };
}

const LONG_SIDE = 2000;
/** Make a big phone photo smaller before it goes over a weak signal. Falls back to the original file. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (file.size < 600_000) return file;
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, LONG_SIDE / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
