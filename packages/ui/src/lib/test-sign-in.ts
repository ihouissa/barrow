/**
 * Test copies only (SAMPLE_SIGN_IN=on): the app opens as the sample site manager without a password.
 * The web server answers /test-sign-in with "on"; the sign-in page then recognises the sample email in `login_hint`.
 * It runs one time for each tab, so that signing out shows the normal page, where one tap opens the app as another person.
 */
export const TEST_PERSON = 'manager@barrow.test';
const KEY = 'barrow-test-sign-in';

export const stopTestSignIn = () => {
  try { sessionStorage.setItem(KEY, 'done'); } catch { /* private window */ }
};
export const allowTestSignIn = () => {
  try { sessionStorage.removeItem(KEY); } catch { /* private window */ }
};
export async function wantsTestSignIn(): Promise<boolean> {
  try {
    if (sessionStorage.getItem(KEY)) return false;
    const r = await fetch('/test-sign-in', { cache: 'no-store' });
    if (!r.ok || (await r.text()).trim() !== 'on') return false;
    sessionStorage.setItem(KEY, 'done'); // before the redirect: a sign-in that fails must not start again by itself
    return true;
  } catch {
    return false;
  }
}
