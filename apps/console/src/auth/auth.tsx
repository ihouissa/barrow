import { allowTestSignIn, stopTestSignIn, TEST_PERSON, wantsTestSignIn } from '@barrow/ui';
import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts';
import * as React from 'react';
import { configureApi } from '../api/client';
import { OIDC_AUTHORITY, OIDC_CLIENT_ID } from '../config';

export const userManager = new UserManager({
  authority: OIDC_AUTHORITY,
  client_id: OIDC_CLIENT_ID,
  redirect_uri: `${window.location.origin}/auth/callback`,
  post_logout_redirect_uri: `${window.location.origin}/`,
  response_type: 'code', // Authorization Code + PKCE (S256 is the oidc-client-ts default)
  scope: 'openid profile email',
  automaticSilentRenew: true,
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
});

// Module level so the token source exists before any child query runs its first effect.
configureApi({
  getToken: async () => {
    let u = await userManager.getUser();
    if (u?.expired && u.refresh_token) u = await userManager.signinSilent().catch(() => null);
    return u && !u.expired ? u.access_token : null;
  },
  onUnauthorized: () => void userManager.removeUser(),
});

interface AuthState {
  user: User | null;
  /** True until the first read of the stored session (and the callback) finishes. */
  loading: boolean;
  error: string | null;
  /** Where to go after the sign-in redirect lands on /auth/callback. */
  returnTo: string;
  signIn: () => void;
  signOut: () => void;
}
const AuthContext = React.createContext<AuthState | null>(null);
export const useAuth = () => {
  const c = React.useContext(AuthContext);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
};

// React StrictMode mounts twice; an authorization code can only be exchanged once.
let callbackPromise: Promise<User> | null = null;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [returnTo, setReturnTo] = React.useState('/');
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        if (window.location.pathname === '/auth/callback') {
          callbackPromise ??= userManager.signinRedirectCallback();
          const u = await callbackPromise;
          allowTestSignIn();
          if (alive) {
            setReturnTo(typeof u.state === 'string' ? u.state : '/');
            setUser(u);
          }
        } else {
          let u = await userManager.getUser();
          // The access token lives 15 minutes. After a reload, trade the refresh token for a new one instead of signing out.
          if (u?.expired && u.refresh_token) u = await userManager.signinSilent().catch(() => null);
          if ((!u || u.expired) && (await wantsTestSignIn())) {
            await userManager.signinRedirect({ state: window.location.pathname + window.location.search, login_hint: TEST_PERSON, extraQueryParams: { theme: document.documentElement.dataset.theme ?? 'light' } });
            return;
          }
          if (alive) setUser(u && !u.expired ? u : null);
        }
      } catch (e) {
        callbackPromise = null;
        window.history.replaceState({}, '', '/');
        if (alive) setError(e instanceof Error ? e.message : 'Sign-in failed');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    const onLoaded = (u: User) => setUser(u);
    const onGone = () => setUser(null);
    userManager.events.addUserLoaded(onLoaded);
    userManager.events.addUserUnloaded(onGone);
    userManager.events.addAccessTokenExpired(onGone);
    userManager.events.addSilentRenewError(onGone);
    return () => {
      alive = false;
      userManager.events.removeUserLoaded(onLoaded);
      userManager.events.removeUserUnloaded(onGone);
      userManager.events.removeAccessTokenExpired(onGone);
      userManager.events.removeSilentRenewError(onGone);
    };
  }, []);

  const value = React.useMemo<AuthState>(
    () => ({
      user,
      loading,
      error,
      returnTo,
      signIn: () => void userManager.signinRedirect({ state: window.location.pathname + window.location.search, extraQueryParams: { theme: document.documentElement.dataset.theme ?? 'light' } }),
      signOut: () => {
        stopTestSignIn();
        void userManager.signoutRedirect();
      },
    }),
    [user, loading, error, returnTo],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
