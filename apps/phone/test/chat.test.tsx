import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ME = '11111111-1111-4111-8111-111111111111';
const ROOM = '31111111-1111-4111-8111-111111111111';
vi.mock('../src/lib/auth', () => ({ getAccessToken: async () => 'token' }));
vi.mock('../src/lib/session', () => ({ useSite: () => ({ me: { user: { id: ME } }, site: { id: ME, companyId: ME, name: 'Harbour Lane', areas: [] } }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ timeZone: 'Pacific/Auckland', today: '2026-03-14' }) }));
import { Chat } from '../src/screens/Chat';

const at = '2026-03-14T09:00:00.000Z';
const idOf = (n: number) => `21111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const message = (n: number, body = `Message ${n}`) => ({ id: idOf(n), kind: 'message', authorUserId: ME, authorName: 'Callum', companyId: ME, companyName: 'Tallgate', body, data: {}, removed: false, createdAt: at });
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });

/** Like the API: the newest `limit` messages, or those just before one of them. `broken` is a dropped signal. */
let all: ReturnType<typeof message>[];
let broken: boolean;
const server = async (url: string | URL | Request, o?: RequestInit) => {
  const { pathname, searchParams: q } = new URL(String(url));
  if (pathname === '/v1/chat/rooms') return json([{ id: ROOM, name: 'All trades', siteId: ME, hostCompanyId: ME, last: null, companies: [] }]);
  if (o?.method === 'POST') { all.push(message(all.length + 1, JSON.parse(String(o.body)).body)); return json(all.at(-1), 201); }
  if (broken && q.get('before')) throw new TypeError('Failed to fetch');
  const end = q.get('before') ? all.findIndex((m) => m.id === q.get('before')) : all.length;
  return json(all.slice(Math.max(0, end - Number(q.get('limit') ?? 100)), end));
};
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><UiProvider><Chat /></UiProvider></QueryClientProvider>);
const earlier = () => screen.queryByRole('button', { name: 'Earlier messages' });
const words = () => [...screen.getByRole('list', { name: 'Messages' }).querySelectorAll('li p[dir]')].map((p) => p.textContent);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => message(i + 1));

beforeEach(() => { broken = false; vi.stubGlobal('fetch', vi.fn(server)); });

describe('a long chat', () => {
  it('opens everything back to the first message, in order', async () => {
    all = upTo(230);
    show();
    await screen.findByText('Message 230');
    expect(screen.queryByText('Message 130')).toBeNull();
    await userEvent.click(earlier()!);
    await screen.findByText('Message 31');
    await userEvent.click(earlier()!);
    await screen.findByText('Message 1');
    expect(words()).toEqual(all.map((m) => m.body));
    expect(earlier()).toBeNull();
    expect(screen.getByText('This is the start of the chat')).toBeInTheDocument();
  });
  it('has no button when everything is on the screen', async () => {
    all = upTo(100);
    show();
    await screen.findByText('Message 1');
    expect(earlier()).toBeNull();
  });
  it('keeps the messages and says it when earlier ones do not load', async () => {
    all = upTo(150);
    show();
    await screen.findByText('Message 150');
    broken = true;
    await userEvent.click(earlier()!);
    expect(await screen.findByText('Earlier messages did not load. Try again.')).toBeInTheDocument();
    expect(screen.getByText('Message 150')).toBeInTheDocument();
    broken = false;
    await userEvent.click(earlier()!);
    expect(await screen.findByText('Message 1')).toBeInTheDocument();
  });
  it('misses and repeats nothing when a new message comes in after that', async () => {
    all = upTo(150);
    show();
    await screen.findByText('Message 150');
    await userEvent.click(earlier()!);
    await screen.findByText('Message 1');
    await userEvent.type(screen.getByLabelText('Message'), 'Thanks');
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(words()).toEqual(all.map((m) => m.body)));
    expect(words()).toHaveLength(151);
  });
});
