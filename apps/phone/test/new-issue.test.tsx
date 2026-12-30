import { UiProvider } from '@barrow/ui';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
vi.mock('../src/lib/session', () => ({ useSite: () => ({ site: { id: '11111111-1111-4111-8111-111111111111', name: 'Harbour Lane', areas: [] } }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ emergencyNumber: '111' }) }));
vi.mock('../src/lib/useSend', () => ({ useSend: () => ({ send, busy: false }) }));
import { NewIssue } from '../src/screens/NewIssue';

/** What was brought into view, in order. jsdom has no layout, so this stands in for the screen. */
let shown: Element[];
beforeEach(() => {
  shown = [];
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) { shown.push(this); });
  send.mockReset().mockResolvedValue({ state: 'sent', id: 'i', queuedId: 'q', photosRefused: 0 });
  render(<UiProvider><MemoryRouter initialEntries={['/issues/new']}><Routes><Route path="/issues/new" element={<NewIssue />} /><Route path="/issues" element={<p>The list</p>} /></Routes></MemoryRouter></UiProvider>);
});
const report = () => userEvent.click(screen.getByRole('button', { name: 'Report it' }));

describe('reporting an issue', () => {
  it('goes to the choice that is missing, every time, and then sends', async () => {
    await userEvent.type(screen.getByLabelText('Or write it'), 'Guard rail is loose');
    await report();
    const kinds = screen.getByRole('radiogroup', { name: 'What is it?' });
    expect(kinds).toHaveAccessibleDescription('Choose what it is.');
    expect(shown).toEqual([kinds]);
    expect(kinds).toContainElement(document.activeElement as HTMLElement);
    await report();
    expect(shown).toEqual([kinds, kinds]);
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('radio', { name: 'Hazard' }));
    await report();
    expect(await screen.findByText('The list')).toBeInTheDocument();
    expect(shown).toHaveLength(2);
  });
  it('goes to the words when they are missing', async () => {
    await userEvent.click(screen.getByRole('radio', { name: 'Hazard' }));
    await report();
    expect(screen.getByLabelText('Or write it')).toHaveFocus();
    expect(shown).toEqual([screen.getByLabelText('Or write it')]);
  });
  it('shows why an issue was refused', async () => {
    send.mockResolvedValue({ state: 'failed', error: 'You are not on this site any more.' });
    await userEvent.click(screen.getByRole('radio', { name: 'Hazard' }));
    await userEvent.type(screen.getByLabelText('Or write it'), 'Guard rail is loose');
    await report();
    expect(shown).toEqual([(await screen.findByText('You are not on this site any more.')).closest('[role=alert]')]);
  });
});
