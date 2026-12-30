import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../src/lib/http';
import { friendlyError } from '../src/lib/messages';

const join = vi.fn(async () => ({ ok: true }));
const session = { me: { user: { displayName: '', email: '' }, memberships: [], requests: [] as object[] }, refresh: vi.fn(), signOut: vi.fn() };
vi.mock('../src/lib/api', () => ({ api: { publicSites: async () => [{ siteId: '11111111-1111-4111-8111-111111111111', siteName: 'Harbour Lane', companyId: '21111111-1111-4111-8111-111111111111', companyName: 'Builder' }], join: (b: unknown) => join(...([b] as unknown as [])) } }));
vi.mock('../src/lib/session', () => ({ useSession: () => session }));
import { Join } from '../src/screens/Join';

const show = () => render(<UiProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><Join first /></MemoryRouter></QueryClientProvider></UiProvider>);

describe('asking to join a site', () => {
  it('shows no errors at first, plain words after a try, and each error goes when its field is right', async () => {
    show();
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Ask to join' }));
    for (const e of ['Choose your site.', 'Write your full name.', 'Write who you work for.', 'Write your trade or job.', 'Write a phone number.']) expect(screen.getByText(e)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Site' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: 'Site' })).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Your trade or job'), 'Painter');
    expect(screen.queryByText('Write your trade or job.')).toBeNull();
    expect(join).not.toHaveBeenCalled();
  });
  it('sends the form', async () => {
    show();
    await userEvent.click(screen.getByRole('combobox', { name: 'Site' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Harbour Lane, Builder' }));
    for (const [l, v] of [['Your name', 'Nora New'], ['Who do you work for?', 'Acme'], ['Your trade or job', 'Painter'], ['Phone number', '020 1']]) await userEvent.type(screen.getByLabelText(l!), v!);
    await userEvent.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(join).toHaveBeenCalledWith({ siteId: '11111111-1111-4111-8111-111111111111', fullName: 'Nora New', employer: 'Acme', trade: 'Painter', phone: '020 1' });
  });
  it('says what is waiting', () => {
    session.me.requests = [{ siteId: 'x', siteName: 'Harbour Lane', companyName: 'Builder', status: 'pending' }];
    show();
    expect(screen.getByText('Waiting for Harbour Lane')).toBeInTheDocument();
    session.me.requests = [];
  });
});

describe('error messages', () => {
  it('are plain words, never raw text from the server or browser', () => {
    for (const e of [new HttpError(400, 'validation_error', 'String must contain at least 1 character(s)'), new HttpError(500, 'x', 'ECONNREFUSED'), new TypeError('Failed to fetch')]) expect(friendlyError(e)).not.toMatch(/String|ECONN|fetch/);
    expect(friendlyError(new HttpError(409, 'already_issue', ''))).toBe('This note is already an issue.');
  });
});
