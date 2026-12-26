import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { UiProvider } from '@barrow/ui';
import { App } from './App';
import { SessionProvider } from './lib/session';
import { ThemeProvider, applyTheme, readThemePref } from './lib/theme';
import './styles.css';

applyTheme(readThemePref());

const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true, retry: 1 } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiProvider>
      <ThemeProvider>
      <QueryClientProvider client={qc}>
        <BrowserRouter>
          <SessionProvider>
            <App />
          </SessionProvider>
        </BrowserRouter>
      </QueryClientProvider>
      </ThemeProvider>
    </UiProvider>
  </StrictMode>,
);

if ('serviceWorker' in navigator) {
  // A module service worker: the same code runs queue flush, push and cache. Needs a secure context (https or localhost).
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js', { type: 'module', scope: '/' }).catch(() => undefined));
}
