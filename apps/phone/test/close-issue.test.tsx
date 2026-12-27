import { PHOTO_LIMITS } from '@barrow/shared';
import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ME = '11111111-1111-4111-8111-111111111111';
const ISSUE = '21111111-1111-4111-8111-111111111111';
vi.mock('../src/lib/auth', () => ({ getAccessToken: async () => 'token' }));
vi.mock('../src/lib/session', () => ({ useSite: () => ({ me: { user: { id: ME } }, role: 'worker' }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ timeZone: 'Pacific/Auckland' }) }));
vi.mock('../src/components/Recorder', () => ({ VoiceField: () => null }));
import { IssueDetail } from '../src/screens/IssueDetail';

const at = '2026-03-14T09:00:00.000Z';
const issue = {
  id: ISSUE, siteId: ME, siteName: 'Harbour Lane', areaId: null, areaName: null, kind: 'damage', priority: 'normal', status: 'open', text: 'Broken rail',
  reporterUserId: ME, reporterName: 'Joe', reporterEmployer: null, reporterPhone: null, ownerUserId: ME, ownerName: 'Joe', noteId: null, photos: [], files: [], recordings: [],
  outcome: null, doneNote: null, closedByName: null, closedAt: null, createdAt: at, updatedAt: at, lat: null, lng: null, events: [],
};

/** Like the API: the same photo id is kept once, and there is a limit. The signal drops at upload number `dropAt`. */
let kept: string[];
let uploads: number;
let dropAt: number;
let closed: unknown;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const server = async (url: string | URL | Request, init?: RequestInit) => {
  const path = new URL(String(url)).pathname;
  if (path.endsWith('/photos')) {
    uploads += 1;
    if (uploads === dropAt) throw new TypeError('Failed to fetch');
    const id = (init!.body as FormData).get('clientPhotoId') as string;
    if (!kept.includes(id)) {
      if (kept.length >= PHOTO_LIMITS.maxPerItem) return json({ error: { code: 'photo_limit', message: 'Too many' } }, 409);
      kept.push(id);
    }
    return json({ id });
  }
  if (path.endsWith('/close')) { closed = JSON.parse(init!.body as string); return json({ ok: true }); }
  return json(issue);
};

const show = () => render(
  <QueryClientProvider client={new QueryClient()}><UiProvider><MemoryRouter initialEntries={[`/issues/${ISSUE}`]}><Routes><Route path="/issues/:id" element={<IssueDetail />} /></Routes></MemoryRouter></UiProvider></QueryClientProvider>,
);
const fillIn = async (photos: number) => {
  await userEvent.click(await screen.findByRole('button', { name: 'It is done' }));
  await userEvent.type(screen.getByLabelText('Or write it'), 'New rail fitted');
  await userEvent.upload(screen.getByTestId('gallery'), Array.from({ length: photos }, (_, n) => new File([`${n}`], `${n}.jpg`, { type: 'image/jpeg' })));
  await screen.findByAltText(`Photo ${photos}`);
};
const press = () => userEvent.click(screen.getByRole('button', { name: 'Close the issue' }));

beforeEach(() => {
  kept = []; uploads = 0; dropAt = 0; closed = undefined;
  vi.stubGlobal('fetch', vi.fn(server));
  globalThis.URL.createObjectURL = () => 'blob:x';
  globalThis.URL.revokeObjectURL = () => undefined;
});

describe('closing an issue when the signal drops', () => {
  it('a second try sends no photo twice, so five photos still fit', async () => {
    dropAt = 4;
    show();
    await fillIn(5);
    await press();
    expect(await screen.findByText('That was not saved')).toBeInTheDocument();
    expect(kept).toHaveLength(3);
    expect(closed).toBeUndefined();
    await press();
    await waitFor(() => expect(closed).toEqual({ outcome: 'fixed', doneNote: 'New rail fitted' }));
    expect(kept).toHaveLength(5);
  });
  it('closing the sheet and opening it again keeps the words and the same photos', async () => {
    dropAt = 2;
    show();
    await fillIn(2);
    await press();
    await screen.findByText('That was not saved');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByLabelText('Or write it')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'It is done' }));
    expect(screen.getByLabelText('Or write it')).toHaveValue('New rail fitted');
    expect(screen.getByAltText('Photo 2')).toBeInTheDocument();
    await press();
    await waitFor(() => expect(closed).toBeDefined());
    expect(kept).toHaveLength(2);
  });
});
