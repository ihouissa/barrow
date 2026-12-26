import { Banner, BarrowMark, Button } from '@barrow/ui';
import { useState } from 'react';
import { signIn, signUp } from '../lib/auth';

export function Welcome() {
  const [error, setError] = useState(false);
  const go = (fn: () => Promise<void>) => () => void fn().catch(() => setError(true));
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-surface-page px-6 pt-[calc(env(safe-area-inset-top)+3rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      <div className="barrow-enter flex flex-1 flex-col justify-center">
        <BarrowMark aria-hidden className="h-14 self-start" />
        <h1 className="mt-6 text-3xl leading-none">Barrow</h1>
        <p className="mt-4 max-w-xs text-lg text-fg-secondary">What was done, what is wrong, and what is on today. For everybody on site.</p>
      </div>
      <div className="flex flex-col gap-3 pt-10">
        {error ? <Banner tone="danger">The sign-in page did not open. Check your signal and try again.</Banner> : null}
        <Button size="tap" block className="text-lg" onClick={go(signIn)}>Sign in</Button>
        <Button size="tap" variant="secondary" block onClick={go(signUp)}>I am new here</Button>
      </div>
    </div>
  );
}
