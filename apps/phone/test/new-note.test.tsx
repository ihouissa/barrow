import { UiProvider } from '@barrow/ui';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
let role = 'worker';
const site = { id: '11111111-1111-4111-8111-111111111111', name: 'Harbour Lane', areas: [{ id: '31111111-1111-4111-8111-111111111111', name: 'Level 3' }] };
vi.mock('../src/lib/session', () => ({ useSite: () => ({ site, me: { user: { id: 'u' } }, role, can: () => role !== 'subcontractor' }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ today: '2026-03-14', timeZone: 'Pacific/Auckland' }) }));
vi.mock('../src/lib/useSend', () => ({ useSend: () => ({ send, busy: false }) }));
import { NewNote } from '../src/screens/NewNote';

const show = () => render(<UiProvider><MemoryRouter initialEntries={['/notes/new']}><Routes><Route path="/notes/new" element={<NewNote />} /><Route path="/" element={<p>Home</p>} /></Routes></MemoryRouter></UiProvider>);
beforeEach(() => { role = 'worker'; send.mockReset().mockResolvedValue({ state: 'sent', id: 'n', photosRefused: 0 }); globalThis.URL.createObjectURL = () => 'blob:x'; globalThis.URL.revokeObjectURL = () => undefined; });

describe('adding a note', () => {
  it('needs only words: type, save, back home. Today and this site are filled in', async () => {
    show();
    expect(screen.getByLabelText('Your note')).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Your note'), 'Slab is ready');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Home')).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith({ kind: 'note', body: expect.objectContaining({ text: 'Slab is ready', siteId: site.id, noteDate: '2026-03-14', areaId: null, visibility: 'site', hasPhotos: false, hasVoice: false }) }, [], undefined);
  });
  it('a photo alone is enough', async () => {
    show();
    await userEvent.upload(screen.getByTestId('gallery'), new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    await screen.findByAltText('Photo 1');
    await userEvent.click(screen.getByRole('radio', { name: 'Level 3' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![0].body).toMatchObject({ text: '', hasPhotos: true, areaId: site.areas[0]!.id });
    expect(send.mock.calls[0]![1]).toHaveLength(1);
  });
  it('an empty note is not sent, and a refused one stays on screen', async () => {
    const intoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(intoView.mock.contexts).toEqual([screen.getByText('Say or write something, or add a photo.').closest('[role=alert]')]);
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValue({ state: 'failed', error: 'Something is not right.' });
    await userEvent.type(screen.getByLabelText('Your note'), 'keep these words');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Something is not right.')).toBeInTheDocument();
    expect(screen.getByLabelText('Your note')).toHaveValue('keep these words');
  });
  it('subcontractors do not get the crew-only switch', () => {
    role = 'subcontractor';
    show();
    expect(screen.queryByText('Crew only')).toBeNull();
  });
});
