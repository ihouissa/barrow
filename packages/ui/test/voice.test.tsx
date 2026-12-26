import type { Recording } from '@barrow/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceNote, VoicePlayer, minutes } from '../src';

const rec = (over: Partial<Recording> = {}): Recording => ({ id: 'r', stage: 'before', url: '/v1/recordings/r/raw?exp=9999999999', seconds: 14, state: 'ready', words: 'The pump is running', language: 'en', editedBy: null, createdAt: new Date().toISOString(), ...over });
const play = vi.fn(async function (this: HTMLAudioElement) { fireEvent.play(this); });
const pause = vi.fn(function (this: HTMLAudioElement) { fireEvent.pause(this); });
beforeEach(() => { play.mockClear(); pause.mockClear(); Object.assign(HTMLMediaElement.prototype, { play, pause }); });

describe('VoiceNote', () => {
  it('says when words come from the computer, and who corrected them', () => {
    const { rerender } = render(<VoiceNote recording={rec()} label="x" />);
    expect(screen.getByText('The pump is running')).toBeInTheDocument();
    expect(screen.getByText('Written by the computer. It can be wrong.')).toBeInTheDocument();
    rerender(<VoiceNote recording={rec({ editedBy: 'Dev Parmar' })} label="x" />);
    expect(screen.getByText('Words corrected by Dev Parmar')).toBeInTheDocument();
    expect(screen.queryByText(/computer/)).toBeNull();
  });
  it('Arabic runs from right to left', () => {
    render(<VoiceNote recording={rec({ words: 'المضخة تعمل', language: 'ar' })} label="x" />);
    const p = screen.getByText('المضخة تعمل');
    expect(p).toHaveAttribute('dir', 'auto');
    expect(p).toHaveAttribute('lang', 'ar');
  });
  it.each([['waiting', 'Writing down the words'], ['working', 'Writing down the words'], ['silent', 'No speech was heard. The recording is kept.'], ['failed', 'The words could not be written down. The recording is kept.']] as const)('%s: plain words, and it can always be played', (state, text) => {
    render(<VoiceNote recording={rec({ state, words: '' })} label="x" />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
  });
  it('corrects words, keeps them in the box when saving fails, and offers another try only when there are none', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('no signal')).mockResolvedValue(undefined);
    const { rerender } = render(<VoiceNote recording={rec()} label="x" onSave={onSave} onRetry={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Correct' }));
    await userEvent.type(screen.getByLabelText('What was said'), ' again');
    await userEvent.click(screen.getByRole('button', { name: 'Save words' }));
    expect(screen.getByLabelText('What was said')).toHaveValue('The pump is running again');
    await userEvent.click(screen.getByRole('button', { name: 'Save words' }));
    await waitFor(() => expect(screen.queryByLabelText('What was said')).toBeNull());
    expect(onSave).toHaveBeenLastCalledWith('The pump is running again');
    const onRetry = vi.fn(async () => undefined);
    rerender(<VoiceNote recording={rec({ state: 'failed', words: '' })} label="x" onSave={onSave} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Write the words' })).toBeInTheDocument();
  });
});

describe('VoicePlayer', () => {
  it('gets a new link when the old one is too old', async () => {
    const renew = vi.fn(async () => 'https://api.test/new?exp=9999999999');
    const { container } = render(<VoicePlayer src="https://api.test/old?exp=1" seconds={5} label="x" renew={renew} />);
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(renew).toHaveBeenCalledOnce();
    expect(container.querySelector('audio')!.src).toContain('/new');
    expect(await screen.findByRole('button', { name: 'Stop playing' })).toBeInTheDocument();
  });
  it('starting one stops the other', async () => {
    render(<><VoicePlayer src="a" seconds={5} label="one" /><VoicePlayer src="b" seconds={5} label="two" /></>);
    const [one, two] = screen.getAllByRole('button', { name: 'Play' });
    await userEvent.click(one!); await userEvent.click(two!);
    expect(screen.getAllByRole('button', { name: 'Stop playing' })).toHaveLength(1);
  });
  it('shows minutes and seconds', () => { expect([0, 9, 61, 179.9].map(minutes)).toEqual(['0:00', '0:09', '1:01', '2:59']); });
});
