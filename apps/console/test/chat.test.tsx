import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

const call = vi.fn();
vi.mock('../src/api/client', () => ({ api: (...a: unknown[]) => call(...a), messageOf: (e: Error) => e.message, photoUrl: (p: string) => p }));
vi.mock('../src/session', () => ({ useCompany: () => ({ companyId: 'c1', siteId: 's1', can: () => true, today: '2026-03-14', timeZone: 'Pacific/Auckland', me: { user: { id: 'u' } } }) }));
import { ChatPage } from '../src/pages/ChatPage';

const all = Array.from({ length: 150 }, (_, n) => ({ id: `m${n + 1}`, kind: 'message', authorUserId: 'x', authorName: 'Callum', companyId: 'c2', companyName: 'Tallgate', body: `Message ${n + 1}`, data: {}, removed: false, createdAt: '2026-03-14T09:00:00Z' }));

it('reads back to the start of a long chat, and keeps the messages when the connection drops', async () => {
  let broken = true;
  call.mockImplementation(async (path: string) => {
    const { pathname, searchParams: q } = new URL(path, 'http://x');
    if (pathname === '/v1/chat/rooms') return [{ id: 'r1', name: 'All trades', siteId: 's1', hostCompanyId: 'c1', last: null, companies: [] }];
    if (broken && q.get('before')) throw new Error('No connection');
    const end = q.get('before') ? all.findIndex((m) => m.id === q.get('before')) : all.length;
    return all.slice(Math.max(0, end - Number(q.get('limit') ?? 100)), end);
  });
  render(<UiProvider><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ChatPage /></MemoryRouter></QueryClientProvider></UiProvider>);
  await screen.findByText('Message 150');
  expect(screen.queryByText('Message 50')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Earlier messages' }));
  expect(await screen.findByText('Earlier messages did not load. Try again.')).toBeInTheDocument();
  expect(screen.getByText('Message 150')).toBeInTheDocument();
  broken = false;
  await userEvent.click(screen.getByRole('button', { name: 'Earlier messages' }));
  expect(await screen.findByText('Message 1')).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(150);
  expect(screen.getByText('This is the start of the chat')).toBeInTheDocument();
});
