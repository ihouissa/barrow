import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';

const { site } = vi.hoisted(() => ({ site: { id: 's1', companyId: 'c1', companyName: 'Builder', name: 'Harbour Lane', areas: [] } }));
vi.mock('../src/lib/session', () => { const s = { site, sites: [site], me: { user: { id: 'u' } }, setSite: vi.fn(), stale: false }; return { useSite: () => s, useSession: () => s }; });
vi.mock('../src/lib/useQueue', () => { const q = { items: [], reload: async () => undefined, flush: async () => null }; return { useQueue: () => q }; });
vi.mock('../src/lib/sse', () => ({ openStream: () => () => undefined }));
vi.mock('../src/lib/api', () => ({ api: { news: async () => [{ id: '1', readAt: null }, { id: '2', readAt: 'x' }] } }));
import { Layout } from '../src/components/Layout';

it('moves between tabs, also in browsers where scrollTo returns a promise', async () => {
  window.scrollTo = vi.fn(() => Promise.resolve()) as never;
  render(<UiProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><Routes><Route element={<Layout />}><Route index element={<p>Notes page</p>} /><Route path="news" element={<p>News page</p>} /><Route path="chat" element={<p>Chat page</p>} /></Route></Routes></MemoryRouter></QueryClientProvider></UiProvider>);
  expect(await screen.findByText('not read')).toBeInTheDocument(); // one unread news item, shown on the tab
  await userEvent.click(screen.getByRole('link', { name: /News/ }));
  expect(screen.getByText('News page')).toBeInTheDocument();
  expect(window.scrollTo).toHaveBeenCalledTimes(2); // each page starts at its top
  await userEvent.click(screen.getByRole('link', { name: 'Chat' }));
  expect(screen.getByText('Chat page')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
  expect(window.scrollTo).toHaveBeenCalledTimes(2); // except the chat, which opens at its newest message
});
