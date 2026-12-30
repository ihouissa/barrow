import { UiProvider } from '@barrow/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

const sendNews = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/api', () => ({ api: { newsTemplates: async () => [], newsPolicy: async () => ({ newsApproval: 'none' }), sendNews } }));
vi.mock('../src/lib/session', () => ({ useSite: () => ({ site: { id: 's1', companyId: 'c1' }, can: () => true }) }));
vi.mock('../src/lib/useCompany', () => ({ useCompany: () => ({ today: '2026-03-14', timeZone: 'Pacific/Auckland' }) }));
import { NewNews } from '../src/screens/NewNews';

beforeEach(async () => {
  sendNews.mockReset().mockResolvedValue({});
  render(<UiProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><NewNews /></MemoryRouter></QueryClientProvider></UiProvider>);
  await userEvent.type(screen.getByLabelText('Headline'), 'Road closed');
  await userEvent.type(screen.getByLabelText('What do people need to know?'), 'Use the north gate');
});
const send = () => userEvent.click(screen.getByRole('button', { name: 'Send news' }));

it('asks for a time when another day is chosen, so the day is not lost', async () => {
  fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-03-16' } });
  await send();
  expect(screen.getByText(/Add a time, or people will not see the day/)).toBeInTheDocument();
  expect(screen.getByLabelText(/^Time/)).toHaveFocus();
  expect(sendNews).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/^Time/), { target: { value: '07:00' } });
  await send();
  await waitFor(() => expect(sendNews).toHaveBeenCalledWith(expect.objectContaining({ happensAt: '2026-03-15T18:00:00.000Z' })));
});

it('news without a day needs no time', async () => {
  await send();
  await waitFor(() => expect(sendNews).toHaveBeenCalledWith(expect.objectContaining({ happensAt: null })));
});
