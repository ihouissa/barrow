import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ME = '11111111-1111-4111-8111-111111111111';
const id = (n: number) => `${n}1111111-1111-4111-8111-111111111111`;
let role = 'worker';
vi.mock('../src/lib/auth', () => ({ getAccessToken: async () => 'token' }));
vi.mock('../src/lib/session', () => ({ useSite: () => ({ me: { user: { id: ME } }, role, site: { id: ME, name: 'Harbour Lane', areas: [] } }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ timeZone: 'Pacific/Auckland', today: '2026-03-14' }) }));
import { SendNotes } from '../src/screens/SendNotes';

const at = '2026-03-14T09:00:00.000Z';
const note = (n: number, over = {}) => ({ id: id(n), siteId: ME, siteName: 'Harbour Lane', areaId: null, areaName: 'Bathroom', noteDate: '2026-03-14', text: `Note ${n}`, visibility: 'site', authorUserId: ME, authorName: 'Joe', authorEmployer: null, lat: 1, lng: 2, photos: [], files: [], recording: null, issueId: null, editedAt: null, createdAt: at, ...over });
const voice = (words: string) => ({ id: id(9), stage: 'before', url: '/v', seconds: 5, state: words ? 'ready' : 'waiting', words, language: 'en', editedBy: null, createdAt: at });
let notes: unknown[]; let asked: { url: string; body: unknown }[]; let answer: () => Response;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const show = (path = '/notes/send') => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><UiProvider><MemoryRouter initialEntries={[path]}><SendNotes /></MemoryRouter></UiProvider></QueryClientProvider>);
const press = (name: RegExp | string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  role = 'worker'; asked = []; answer = () => json({ format: 'x' });
  notes = [note(2, { text: 'Bathroom wall has water damage', photos: [{ id: id(5), stage: 'before', url: '/p', createdAt: at }] }), note(3, { visibility: 'crew' }), note(4, { text: '', recording: voice('The rail is loose') }), note(6, { text: '', recording: voice('') })];
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { asked.push({ url, body: init?.body ? JSON.parse(init.body as string) : null }); return url.includes('/file') ? answer() : url.endsWith(id(8)) ? json(note(8, { text: 'An old note', noteDate: '2025-01-02' })) : json({ total: notes.length, items: notes }); }));
});

describe('Send to Sitehand', () => {
  it('a worker chooses from their own notes; nothing can be saved before the look at what is inside', async () => {
    show(); await screen.findByText('Bathroom wall has water damage'); expect(asked[0].url).toContain('authorId=me'); expect(screen.getByRole('button', { name: 'Choose a note' })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /water damage/ })); await press('Next: look at 1 note');
    expect(screen.getByText(/1 note, with the words, the place, the day and the site/)).toBeInTheDocument(); expect(screen.getByText('Your name')).toBeInTheDocument(); expect(screen.getByText('1 photo')).toBeInTheDocument(); expect(screen.getByText(/Not in the file: your position/)).toBeInTheDocument(); expect(screen.getByText('The file leaves Barrow')).toBeInTheDocument();
    expect(asked.some((a) => a.url.includes('/file'))).toBe(false); await press('Make the file'); await screen.findByText('The file is ready'); expect(asked.at(-1)!.body).toEqual({ noteIds: [id(2)], withSound: false }); expect(screen.getByText('barrow-notes-2026-03-14.json')).toBeInTheDocument();
  });
  it('a supervisor sees the notes of everybody', async () => { role = 'supervisor'; show(); await screen.findByText('Note 3'); expect(asked[0].url).not.toContain('authorId'); });
  it('says it when a note is for the crew only, and when a computer wrote the words; sound only when chosen', async () => {
    show(`/notes/send?id=${id(3)}&id=${id(4)}`); await screen.findByText('Note 3'); await press('Next: look at 2 notes'); expect(screen.getByText('One note is for the crew only')).toBeInTheDocument(); expect(screen.getByText(/The words of 1 voice note, without the sound. A computer wrote/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: /Add the sound/ })); expect(screen.getByText(/The sound of 1 voice note, and the words/)).toBeInTheDocument(); await press('Make the file'); await screen.findByText('The file is ready'); expect(asked.at(-1)!.body).toMatchObject({ withSound: true });
  });
  it('a voice note without words waits, or goes with its sound', async () => {
    show(`/notes/send?id=${id(6)}`); await screen.findByText('Note 3'); await press('Next: look at 1 note'); expect(screen.getByRole('button', { name: 'Make the file' })).toBeDisabled(); await userEvent.click(screen.getByRole('switch', { name: /Add the sound/ })); expect(screen.getByRole('button', { name: 'Make the file' })).toBeEnabled();
  });
  it('a note that is older than the list can still be sent from its own page', async () => { show(`/notes/send?id=${id(8)}`); await screen.findByText('An old note'); await press('Next: look at 1 note'); expect(screen.getByText('An old note')).toBeInTheDocument(); });
  it('a refusal from the server is shown, and no file appears', async () => {
    answer = () => json({ error: 'too_big', message: 'These notes are too big for one file.' }, 413); show(`/notes/send?id=${id(2)}`); await screen.findByText('Note 3'); await press('Next: look at 1 note'); await press('Make the file'); expect(await screen.findByText('That was not saved')).toBeInTheDocument(); 
    // The whole text: for a moment a hidden copy, with the title in front, is there for screen readers.
    expect(screen.getByText('These notes are too big for one file. Choose fewer notes, or leave out the sound.')).toBeInTheDocument(); expect(screen.queryByText('The file is ready')).not.toBeInTheDocument();
  });
});
