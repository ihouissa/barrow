import { stopTestSignIn, TEST_PERSON } from '@barrow/ui';
import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts';
import { CLIENT_ID, ISSUER } from './config';
import { clearMirror, mirrorSession } from './session-mirror';

export const userManager = new UserManager({
  authority: ISSUER,
  client_id: CLIENT_ID,
  redirect_uri: `${location.origin}/auth/callback`,
  post_logout_redirect_uri: location.origin,
  response_type: 'code', // Authorization Code + PKCE (S256, the library default for public clients)
  scope: 'openid profile email',
  userStore: new WebStorageStateStore({ store: window.localStorage }),
  automaticSilentRenew: true,
});

const mirror = (u: User | null) =>
  u
    ? mirrorSession({ accessToken: u.access_token, refreshToken: u.refresh_token, expiresAt: u.expires_at ?? Math.floor(Date.now() / 1000) + 300 })
    : clearMirror();

userManager.events.addUserLoaded((u) => void mirror(u));
userManager.events.addUserUnloaded(() => void clearMirror());

export async function currentUser(): Promise<User | null> {
  const u = await userManager.getUser();
  if (u) void mirror(u);
  return u;
}

/** Access token for the API. Refreshes when it is close to expiry and the device is online. */
export async function getAccessToken(): Promise<string | null> {
  const u = await userManager.getUser();
  if (!u) return null;
  if ((u.expires_in ?? 0) < 30 && navigator.onLine) {
    try {
      return (await userManager.signinSilent())?.access_token ?? u.access_token;
    } catch {
      return u.access_token;
    }
  }
  return u.access_token;
}

/** The sign-in page opens in the same colours as the app. */
const look = () => ({ theme: document.documentElement.dataset.theme ?? 'light' });
export const signIn = () => userManager.signinRedirect({ state: { returnTo: location.pathname }, extraQueryParams: look() });
export const signInToTest = () => userManager.signinRedirect({ state: { returnTo: location.pathname }, login_hint: TEST_PERSON, extraQueryParams: look() });
/**
 * Same PKCE request, sent to Keycloak's registration page. A second manager only changes the
 * authorization endpoint; the sign-in state sits in the shared state store, so `userManager` finishes the callback.
 */
const registrationManager = new UserManager({
  authority: ISSUER,
  client_id: CLIENT_ID,
  redirect_uri: `${location.origin}/auth/callback`,
  response_type: 'code',
  scope: 'openid profile email',
  metadata: { issuer: ISSUER, authorization_endpoint: `${ISSUER}/protocol/openid-connect/registrations` },
});
export const signUp = () => registrationManager.signinRedirect({ state: { returnTo: '/' }, extraQueryParams: look() });
export async function signOut() {
  stopTestSignIn();
  await clearMirror();
  await userManager.signoutRedirect().catch(async () => {
    await userManager.removeUser();
    location.assign('/');
  });
}
