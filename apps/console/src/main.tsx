import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UiProvider } from '@barrow/ui';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { ApiError } from './api/client';
import { AuthProvider } from './auth/auth';
import { ThemeProvider, applyTheme, readThemePref } from './theme';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
    },
  },
});

applyTheme(readThemePref());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiProvider>
      <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
      </ThemeProvider>
    </UiProvider>
  </StrictMode>,
);
