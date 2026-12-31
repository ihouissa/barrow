import { Pause, PenLine, Play, RotateCw } from 'lucide-react';
import * as React from 'react';
import type { Recording } from '@barrow/shared';
import { cn } from '../lib/cn';
import { Button, IconButton, Spinner } from './button';
import { Textarea } from './form';
import { Unsaved } from './overlay';

export const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Only one recording talks at a time. */
let playing: HTMLAudioElement | null = null;

export interface VoicePlayerProps {
  src: string;
  /** Length in seconds. Fresh recordings on the phone do not know their own length. */
  seconds: number;
  /** What it is, for screen readers: "Voice note by Joe Fenwick". */
  label: string;
  /** Links stop working after some minutes. Get a new one when this one is too old. */
  renew?: () => Promise<string>;
  className?: string;
}
const expired = (src: string) => { const m = /[?&]exp=(\d+)/.exec(src); return !!m && Number(m[1]) * 1000 < Date.now() + 5000; };

/** One big button, a bar to jump with, and the time. */
export function VoicePlayer({ src, seconds, label, renew, className }: VoicePlayerProps) {
  const audio = React.useRef<HTMLAudioElement>(null);
  const [on, setOn] = React.useState(false);
  const [at, setAt] = React.useState(0);
  const [problem, setProblem] = React.useState(false);
  const renewed = React.useRef(false);
  React.useEffect(() => { const a = audio.current; return () => { a?.pause(); if (playing === a) playing = null; }; }, []);

  const play = async (fresh = false) => {
    const a = audio.current!;
    setProblem(false);
    try {
      if (renew && (fresh || expired(a.src || src))) { a.src = await renew(); a.currentTime = at; }
      if (playing && playing !== a) playing.pause();
      playing = a;
      await a.play();
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // stopped before it began
      if (renew && !renewed.current) { renewed.current = true; return play(true); }
      setProblem(true);
    }
  };
  const Icon = on ? Pause : Play;
  return (
    <div role="group" aria-label={label} className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center gap-3">
        <IconButton label={on ? 'Stop playing' : 'Play'} size="tap" variant="tint" className="rounded-pill" onClick={() => (on ? audio.current!.pause() : void play())}><Icon aria-hidden className="size-icon-md fill-current" /></IconButton>
        <input type="range" aria-label="Jump to" min={0} max={Math.max(seconds, 0.1)} step={0.1} value={Math.min(at, seconds)} aria-valuetext={`${minutes(at)} of ${minutes(seconds)}`} className="barrow-range h-tap min-w-0 flex-1" style={{ '--at': `${(Math.min(at, seconds) / Math.max(seconds, 0.1)) * 100}%` } as React.CSSProperties}
          onChange={(e) => { const v = Number(e.target.value); setAt(v); if (audio.current!.readyState > 0) audio.current!.currentTime = v; }} />
        <span className="shrink-0 text-sm text-fg-secondary tabular-nums">{minutes(on || at ? at : seconds)}</span>
      </div>
      {problem ? <p role="alert" className="text-sm font-medium text-danger-tint-fg">It does not play right now. Check your signal and try again.</p> : null}
      <audio ref={audio} src={src} preload="none" onPlay={() => { renewed.current = false; if (at && audio.current && Math.abs(audio.current.currentTime - at) > 1) audio.current.currentTime = at; setOn(true); }} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
    </div>
  );
}

export interface VoiceNoteProps {
  recording: Recording;
  label: string;
  /** Turn an API path into a full address. */
  link?: (path: string) => string;
  renew?: () => Promise<string>;
  /** Given when this person may correct the words. */
  onSave?: (words: string) => Promise<unknown>;
  onRetry?: () => Promise<unknown>;
  /** Short lists: player and words, without buttons. */
  brief?: boolean;
}
const LATE = 5 * 60_000;

/** A recording with its words. The sound is always there; the words say where they come from. */
export function VoiceNote({ recording: r, label, link = (p) => p, renew, onSave, onRetry, brief }: VoiceNoteProps) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); setDraft(null); } catch { /* the app shows why; the words stay in the box */ } finally { setBusy(false); } };
  const waiting = (r.state === 'waiting' || r.state === 'working') && !r.editedBy;
  const none = !waiting && !r.words;
  return (
    <div className="flex flex-col gap-2">
      <VoicePlayer src={link(r.url)} renew={renew} seconds={r.seconds} label={label} />
      {draft !== null ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => onSave!(draft)); }}>
          <Unsaved when={draft !== r.words} />
          <Textarea autoFocus aria-label="What was said" dir="auto" rows={4} maxLength={6000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2"><Button type="submit" size="lg" loading={busy}>Save words</Button><Button size="lg" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button></div>
        </form>
      ) : waiting ? (
        <p role="status" className="flex items-center gap-2 text-fg-secondary"><Spinner className="size-icon-sm" />{Date.now() - Date.parse(r.createdAt) > LATE ? 'The words take longer than usual. You can listen now.' : 'Writing down the words'}</p>
      ) : (
        <>
          {r.words ? <p dir="auto" lang={r.language ?? undefined} className={cn('whitespace-pre-wrap', brief ? 'line-clamp-5' : 'text-lg')}>{r.words}</p>
            : <p className="text-fg-secondary">{r.state === 'silent' ? 'No speech was heard. The recording is kept.' : 'The words could not be written down. The recording is kept.'}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {r.words || r.editedBy ? <p className="text-sm text-fg-muted">{r.editedBy ? `Words corrected by ${r.editedBy}` : 'Written by the computer. It can be wrong.'}</p> : null}
            {!brief && onSave ? <Button variant="secondary" onClick={() => setDraft(r.words)}><PenLine aria-hidden className="size-icon-sm" />{none ? 'Write the words' : 'Correct'}</Button> : null}
            {!brief && none && onRetry ? <Button variant="secondary" loading={busy} onClick={() => void run(onRetry)}><RotateCw aria-hidden className="size-icon-sm" />Try again</Button> : null}
          </div>
        </>
      )}
    </div>
  );
}
