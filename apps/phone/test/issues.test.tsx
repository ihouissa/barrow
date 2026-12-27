import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ME = '11111111-1111-4111-8111-111111111111';
vi.mock('../src/lib/auth', () => ({ getAccessToken: async () => 'token' }));
vi.mock('../src/lib/session', () => ({ useSite: () => ({ me: { user: { id: ME } }, role: 'supervisor', can: () => true, site: { id: ME, name: 'Harbour Lane', areas: [] } }) }));
vi.mock('../src/lib/useQueue', () => ({ useQueueCtx: () => ({ items: [], reload: async () => undefined, flush: async () => undefined }) }));
import { Issues } from '../src/screens/Issues';

const at = '2026-03-14T09:00:00.000Z';
const issue = (n: number) => ({
  id: `21111111-1111-4111-8111-${String(n).padStart(12, '0')}`, siteId: ME, siteName: 'Harbour Lane', areaId: null, areaName: null, kind: 'damage', priority: 'normal', status: 'open', text: `Issue ${n}`,
  reporterUserId: ME, reporterName: 'Joe', ownerUserId: null, ownerName: null, noteId: null, photos: [], files: [], recordings: [], outcome: null, doneNote: null, closedByName: null, closedAt: null, createdAt: at, updatedAt: at,
});

/** Like the API: one page of `total` issues. `broken` is a dropped signal. */
let total: number;
let broken: boolean;
const server = async (url: string | URL | Request) => {
  const q = new URL(String(url)).searchParams;
  const from = Number(q.get('offset') ?? 0);
  if (broken) throw new TypeError('Failed to fetch');
  const items = Array.from({ length: total }, (_, n) => issue(n + 1)).slice(from, from + Number(q.get('limit')));
  return new Response(JSON.stringify({ total: items.length ? total : 0, items }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><UiProvider><MemoryRouter><Issues /></MemoryRouter></UiProvider></QueryClientProvider>);
const more = () => screen.queryByRole('button', { name: 'Show more issues' });

beforeEach(() => { broken = false; vi.stubGlobal('fetch', vi.fn(server)); });

describe('a long list of issues', () => {
  it('says how many there are and opens the rest', async () => {
    total = 63;
    show();
    expect(await screen.findByText('50 of 63 issues')).toBeInTheDocument();
    expect(screen.queryByText('Issue 51')).toBeNull();
    await userEvent.click(more()!);
    expect(await screen.findByText('Issue 63')).toBeInTheDocument();
    expect(screen.getByText('Issue 1')).toBeInTheDocument();
    expect(screen.getByText('All 63 issues')).toBeInTheDocument();
    expect(more()).toBeNull();
  });
  it('says nothing extra when all of them fit', async () => {
    total = 50;
    show();
    await screen.findByText('Issue 50');
    expect(screen.queryByRole('status')).toBeNull();
    expect(more()).toBeNull();
  });
  it('keeps the list and says it when the next ones do not load', async () => {
    total = 63;
    show();
    await screen.findByText('50 of 63 issues');
    broken = true;
    await userEvent.click(more()!);
    expect(await screen.findByText('More issues did not load. Try again.')).toBeInTheDocument();
    expect(screen.getByText('Issue 1')).toBeInTheDocument();
    broken = false;
    await userEvent.click(more()!);
    expect(await screen.findByText('Issue 63')).toBeInTheDocument();
  });
});
