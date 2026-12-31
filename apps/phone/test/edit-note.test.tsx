import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

const ME = '11111111-1111-4111-8111-111111111111';
const NOTE = '21111111-1111-4111-8111-111111111111';
vi.mock('../src/lib/auth', () => ({ getAccessToken: async () => 'token' }));
vi.mock('../src/lib/session', () => ({ useSite: () => ({ me: { user: { id: ME } }, role: 'worker', site: { id: ME, areas: [] } }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ today: '2026-03-14' }) }));
vi.mock('../src/lib/useQueue', () => ({ useQueueCtx: () => ({ items: [], reload: async () => undefined, flush: async () => undefined }) }));
import { NoteDetail } from '../src/screens/NoteDetail';

let saved: unknown;
const note = {
  id: NOTE, siteId: ME, siteName: 'Harbour Lane', areaId: null, areaName: null, noteDate: '2026-03-14', text: 'Yard is clear', visibility: 'site', authorUserId: ME, authorName: 'Joe', authorEmployer: null,
  lat: null, lng: null, photos: [], files: [], recording: null, issueId: null, editedAt: null, createdAt: '2026-03-14T09:00:00.000Z',
};
beforeEach(() => {
  saved = undefined;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') saved = JSON.parse(init.body as string);
    return new Response(JSON.stringify(note), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});

const edit = async () => {
  render(<QueryClientProvider client={new QueryClient()}><UiProvider><MemoryRouter initialEntries={[`/notes/${NOTE}`]}><Routes><Route path="/notes/:id" element={<NoteDetail />} /></Routes></MemoryRouter></UiProvider></QueryClientProvider>);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  return screen.findByLabelText('Your note');
};
const close = () => userEvent.click(within(screen.getByRole('dialog', { name: 'Edit note' })).getByRole('button', { name: 'Close' }));

it('closing the sheet asks before changed words are thrown away', async () => {
  await userEvent.type(await edit(), ', mats are down');
  await close();
  await userEvent.click(await screen.findByRole('button', { name: 'Keep writing' }));
  expect(screen.getByLabelText('Your note')).toHaveValue('Yard is clear, mats are down');
  await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
  await waitFor(() => expect(saved).toEqual({ text: 'Yard is clear, mats are down', areaId: null }));
  await waitFor(() => expect(screen.queryByLabelText('Your note')).toBeNull());
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('closing the sheet does not ask when nothing changed', async () => {
  await edit();
  await close();
  await waitFor(() => expect(screen.queryByLabelText('Your note')).toBeNull());
  expect(screen.queryByRole('alertdialog')).toBeNull();
});
