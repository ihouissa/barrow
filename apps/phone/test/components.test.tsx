import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { QueuePanel } from '../src/components/QueuePanel';
import { checkPhoto } from '../src/lib/photos';
import { isRetryable, HttpError } from '../src/lib/http';
import { OfflineBanner } from '../src/components/Layout';
import type { Queued } from '../src/lib/db';

const item = (over: Partial<Queued> = {}) => ({
  id: 'k', userId: 'u', companyId: 'c', kind: 'note', status: 'waiting', attempts: 0, createdAt: new Date().toISOString(), photos: [],
  body: { idempotencyKey: 'k', clientCreatedAt: '', siteId: 's', areaId: null, noteDate: '2026-03-14', text: 'Slab is ready', hasPhotos: false, visibility: 'site', lat: null, lng: null },
  ...over,
}) as Queued;

describe('checkPhoto', () => {
  it('accepts JPEG/PNG/WebP up to 10 MB', () => {
    expect(checkPhoto({ type: 'image/jpeg', size: 1000 }, 0).ok).toBe(true);
    expect(checkPhoto({ type: 'image/webp', size: 10 * 1024 * 1024 }, 2).ok).toBe(true);
  });
  it('rejects wrong type, too large, empty and a 6th photo', () => {
    expect(checkPhoto({ type: 'application/pdf', size: 10 }, 0).ok).toBe(false);
    expect(checkPhoto({ type: 'image/gif', size: 10 }, 0).ok).toBe(false);
    expect(checkPhoto({ type: 'image/png', size: 10 * 1024 * 1024 + 1 }, 0).ok).toBe(false);
    expect(checkPhoto({ type: 'image/png', size: 0 }, 0).ok).toBe(false);
    expect(checkPhoto({ type: 'image/png', size: 10 }, 5).ok).toBe(false);
  });
});

describe('isRetryable', () => {
  it('follows the API contract', () => {
    expect(isRetryable(new TypeError('Failed to fetch'))).toBe(true);
    for (const s of [408, 429, 500, 503]) expect(isRetryable(new HttpError(s, 'x', 'x'))).toBe(true);
    for (const s of [400, 401, 403, 413, 415, 422]) expect(isRetryable(new HttpError(s, 'x', 'x'))).toBe(false);
  });
});

describe('OfflineBanner', () => {
  it('is one message that says what is saved', () => {
    const { rerender } = render(<OfflineBanner waiting={0} />);
    expect(screen.getByText(/You can still speak and write/)).toBeInTheDocument();
    rerender(<OfflineBanner waiting={2} />);
    expect(screen.getAllByText('No signal')).toHaveLength(1);
    expect(screen.getByText(/2 saved on this phone. They go out by themselves/)).toBeInTheDocument();
    rerender(<OfflineBanner waiting={1} />);
    expect(screen.getByText(/1 saved on this phone. It goes out by itself/)).toBeInTheDocument();
  });
});

describe('QueuePanel', () => {
  const show = (q: Queued[], online: boolean, send = vi.fn()) => { const r = render(<QueuePanel items={q} online={online} onChange={() => undefined} onSendNow={send} />); return { ...r, send }; };
  it('without signal it waits; with signal it can be sent now', async () => {
    const off = show([item()], false);
    expect(screen.getByText('Waiting for signal: Note')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    off.unmount();
    const on = show([item()], true);
    await userEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(on.send).toHaveBeenCalled();
  });
  it('a refused note keeps its words on screen and can be tried again or deleted', () => {
    show([item({ status: 'failed', lastError: 'That area is not on this site any more.' })], true);
    expect(screen.getByText('Note was not accepted')).toBeInTheDocument();
    expect(screen.getByText('Slab is ready')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });
  it('is not there when nothing waits', () => { expect(show([], true).container).toBeEmptyDOMElement(); });
});
