import type { Photo } from '@barrow/shared';
import type { Config } from '../config.js';
import { signQuery } from './sign.js';

/** Short-lived, company-bound URL for a photo, usable in <img src> without an Authorization header. */
export function photoUrl(c: Config, photoId: string, companyId: string): { url: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + c.PHOTO_URL_TTL_SECONDS;
  const sig = signQuery(c.SIGNING_SECRET, `${photoId}.${companyId}.${exp}`);
  return { url: `/v1/photos/${photoId}/raw?t=${companyId}&exp=${exp}&sig=${sig}`, expiresAt: new Date(exp * 1000).toISOString() };
}

/** Photos as the apps receive them: rows from `photosOf` with a ready-to-use link. */
export const withUrls = (c: Config, companyId: string, rows: { id: string; stage: Photo['stage']; createdAt: string }[]): Photo[] =>
  rows.map((p) => ({ id: p.id, stage: p.stage, createdAt: new Date(p.createdAt).toISOString(), url: photoUrl(c, p.id, companyId).url }));
