import { useEffect, useRef, useState } from 'react';

import { allowTestSignIn, Banner, Button, Spinner } from '@barrow/ui';
import { userManager } from '../lib/auth';

/** OIDC redirect target: exchanges the code (PKCE) for tokens. */
export function Callback() {

  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return; // StrictMode runs effects twice; the code can only be used once.
    done.current = true;
    userManager
      .signinCallback()
      .then((u) => {
        allowTestSignIn();
        const rt = (u?.state as { returnTo?: string } | undefined)?.returnTo;
        // Full reload so SessionProvider re-reads the stored user.
        window.location.replace(rt && rt.startsWith('/') && !rt.startsWith('/auth') ? rt : '/');
      })
      .catch(() => setError('We could not finish signing you in. Try again.'));
  }, []);
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      {error ? (
        <>
          <Banner tone="danger" title="Sign-in did not finish">{error}</Banner>
          <Button size="tap" onClick={() => window.location.replace('/')}>Back to start</Button>
        </>
      ) : (
        <>
          <Spinner label="Signing you in" className="size-icon-lg" />
          <p className="text-fg-secondary">Signing you in...</p>
        </>
      )}
    </div>
  );
}
