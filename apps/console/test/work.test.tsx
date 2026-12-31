// The three things people do most in the console: turn a note into an issue, close an issue, send news.
import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const call = vi.fn();
vi.mock('../src/api/client', () => ({ api: (...a: unknown[]) => call(...a), messageOf: (e: Error) => e.message, photoUrl: (p: string) => p, downloadFile: vi.fn() }));
vi.mock('../src/session', () => {
  const s = { companyId: 'c1', siteId: 's1', site: { id: 's1', areas: [] }, sites: [{ id: 's1', name: 'Harbour Lane', status: 'active', areas: [] }], can: () => true, today: '2026-03-14', timeZone: 'Pacific/Auckland', me: { user: { id: 'u' } } };
  return { useCompany: () => s, useSession: () => s };
});
import { CloseIssue, IssueSheet } from '../src/pages/IssuesPage';
import { Compose, ReadersDialog } from '../src/pages/NewsPage';
import { ToIssue } from '../src/pages/NotesPage';

const show = (ui: React.ReactElement) => render(<UiProvider><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider></UiProvider>);
let approval = 'none';
beforeEach(() => {
  approval = 'none';
  call.mockReset().mockImplementation(async (path: string) => {
    if (path.endsWith('/people')) return [{ userId: 'p1', name: 'Callum Reid', trade: 'Scaffolder' }];
    if (path.endsWith('/news-policy')) return { newsApproval: approval };
    if (path.endsWith('/readers')) return [{ userId: '1', name: 'Joe', employer: 'Builder', readAt: null }, { userId: '2', name: 'Mei', employer: 'Builder', readAt: '2026-03-13T20:00:00Z' }];
    if (path.endsWith('/news-templates')) return [{ id: 't1', name: 'Crane lift', kind: 'general', title: 'Lift today', body: 'Keep clear', urgent: false }];
    return { issueId: 'i1' };
  });
});
const posted = () => call.mock.calls.filter(([, o]) => o?.method === 'POST');
const choose = async (box: string | RegExp, option: string) => { await userEvent.click(screen.getByRole('combobox', { name: box })); await userEvent.click(await screen.findByRole('option', { name: option })); };

it('a note becomes an issue once somebody says what it is', async () => {
  show(<ToIssue note={{ id: 'n1', siteId: 's1', text: '', recording: { words: 'Rail is off' }, authorName: 'Joe' } as never} onClose={() => undefined} />);
  expect(screen.getByText('Rail is off')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Make the issue' })).toBeDisabled();
  await choose(/What is it/, 'Hazard');
  await choose('Who fixes it?', 'Callum Reid, Scaffolder');
  await userEvent.click(screen.getByRole('button', { name: 'Make the issue' }));
  await waitFor(() => expect(posted()).toEqual([['/v1/notes/n1/issue', { method: 'POST', body: { kind: 'hazard', priority: 'normal', ownerUserId: 'p1' } }]]));
});

it('an issue cannot be closed without words', async () => {
  const done = vi.fn();
  show(<CloseIssue id="i1" onClose={done} />);
  await userEvent.click(screen.getByRole('button', { name: 'Close the issue' }));
  expect(screen.getByText('Write what was done.')).toBeInTheDocument();
  expect(screen.getByLabelText(/In a few words/)).toHaveFocus();
  expect(posted()).toEqual([]);
  await userEvent.type(screen.getByLabelText(/In a few words/), 'Rail is back');
  await userEvent.click(screen.getByRole('button', { name: 'Close the issue' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(posted()[0]).toEqual(['/v1/issues/i1/close', { method: 'POST', body: { outcome: 'fixed', doneNote: 'Rail is back' } }]);
});

it('asks before words about a fix are thrown away', async () => {
  const close = vi.fn();
  show(<CloseIssue id="i1" onClose={close} />);
  await userEvent.type(screen.getByLabelText(/In a few words/), 'Rail is back');
  await userEvent.keyboard('{Escape}');
  expect(await screen.findByRole('alertdialog', { name: 'Throw away what you wrote?' })).toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
});

it('asks before a comment in the issue panel is thrown away', async () => {
  const close = vi.fn();
  const at = '2026-03-14T09:00:00.000Z';
  const issue = { id: 'i1', siteId: 's1', siteName: 'Harbour Lane', areaName: null, kind: 'damage', priority: 'normal', status: 'open', text: 'Broken rail', reporterName: 'Joe', reporterEmployer: null, reporterPhone: null, ownerUserId: null, ownerName: null, photos: [], files: [], recordings: [], outcome: null, doneNote: null, closedByName: null, closedAt: null, createdAt: at, updatedAt: at, events: [] };
  call.mockImplementation(async (path: string) => (path.endsWith('/people') ? [] : issue));
  show(<IssueSheet id="i1" onClose={close} />);
  await userEvent.type(await screen.findByLabelText('Add a comment'), 'Waiting for parts');
  await userEvent.keyboard('{Escape}');
  await userEvent.click(await screen.findByRole('button', { name: 'Keep writing' }));
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Add a comment')).toHaveValue('Waiting for parts');
});

describe('sending news', () => {
  it('sends the time as a moment in the time zone of the site', async () => {
    show(<Compose onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/Headline/), 'Lift');
    await userEvent.type(screen.getByLabelText(/What do people need/), 'Keep clear');
    await userEvent.type(screen.getByLabelText(/^Time/), '10:30');
    await userEvent.click(screen.getByRole('button', { name: 'Send news' }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]![1].body).toMatchObject({ siteId: 's1', title: 'Lift', urgent: false, happensAt: '2026-03-13T21:30:00.000Z', includeSubcontractors: true });
  });
  it('asks for a time when another day is chosen, so the day is not lost', async () => {
    show(<Compose onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/Headline/), 'Road closed');
    await userEvent.type(screen.getByLabelText(/What do people need/), 'Use the north gate');
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-03-16' } });
    await userEvent.click(screen.getByRole('button', { name: 'Send news' }));
    expect(screen.getByText(/Add a time, or people will not see the day/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Time/)).toHaveFocus();
    expect(posted()).toEqual([]);
    await userEvent.type(screen.getByLabelText(/^Time/), '07:00');
    await userEvent.click(screen.getByRole('button', { name: 'Send news' }));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0]![1].body.happensAt).toBe('2026-03-15T18:00:00.000Z');
  });
  it('asks before Escape or Cancel throws the words away', async () => {
    const close = vi.fn();
    show(<Compose onClose={close} />);
    await userEvent.type(screen.getByLabelText(/Headline/), 'Road closed');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(await screen.findByRole('button', { name: 'Keep writing' }));
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Headline/)).toHaveValue('Road closed');
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Throw away' }));
    expect(close).toHaveBeenCalledOnce();
  });
  it('a template that nobody changed is not lost work', async () => {
    const close = vi.fn();
    show(<Compose onClose={close} />);
    await choose('Start from', 'Crane lift');
    expect(screen.getByLabelText(/Headline/)).toHaveValue('Lift today');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(close).toHaveBeenCalledOnce();
  });
  it('says so on the button when a manager must check it first', async () => {
    approval = 'requires_approval';
    show(<Compose onClose={() => undefined} />);
    expect(await screen.findByRole('button', { name: 'Send for approval' })).toBeInTheDocument();
  });
  it('names who has not read it', async () => {
    show(<ReadersDialog news={{ id: 'x', title: 'Lift' } as never} onClose={() => undefined} />);
    expect(await screen.findByText('Not yet (1)')).toBeInTheDocument();
    expect(screen.getByText('Joe')).toBeInTheDocument();
    expect(screen.getByText('Read (1)')).toBeInTheDocument();
  });
});
