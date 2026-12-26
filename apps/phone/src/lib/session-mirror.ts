// Copy of the sign-in tokens in IndexedDB so the service worker can fetch news after a push
// and flush the offline queue from Background Sync. The app (localStorage) and the worker (IndexedDB) cannot share storage otherwise.
// Trade-off: the access token sits in IndexedDB, same origin and same exposure as the oidc-client-ts copy in localStorage.
import { CLIENT_ID, ISSUER } from './config';
import { kvDel, kvGet, kvSet, type SessionMirror } from './db';

const SESSION = 'session';
const COMPANY = 'company';

export const mirrorSession = (s: Omit<SessionMirror, 'companyId' | 'userId'> & { userId?: string }) =>
  kvGet<SessionMirror>(SESSION).then((prev) => kvSet(SESSION, { companyId: null, userId: '', ...prev, ...s } satisfies SessionMirror));
export const mirrorCompany = (userId: string, companyId: string | null) => kvSet(COMPANY, { userId, companyId });
export const clearMirror = async () => {
  await kvDel(SESSION);
  await kvDel(COMPANY);
};
export const readCompany = () => kvGet<{ userId: string; companyId: string | null }>(COMPANY);

/** Return a valid access token from the mirror, refreshing it with the refresh token when it is about to expire. */
export async function readFreshToken(): Promise<string | null> {
  const s = await kvGet<SessionMirror>(SESSION);
  if (!s) return null;
  if (s.expiresAt - 30 > Date.now() / 1000) return s.accessToken;
  if (!s.refreshToken) return null;
  try {
    const res = await fetch(`${ISSUER}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: s.refreshToken }),
    });
    if (!res.ok) return null;
    const t = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
    await kvSet(SESSION, { ...s, accessToken: t.access_token, refreshToken: t.refresh_token ?? s.refreshToken, expiresAt: Math.floor(Date.now() / 1000) + t.expires_in });
    return t.access_token;
  } catch {
    return null;
  }
}
