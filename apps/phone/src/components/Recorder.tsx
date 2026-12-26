import { RECORDING_LIMITS, createNoteBody } from '@barrow/shared';
import { Button, FullScreen, FullScreenTitle, IconButton, VoicePlayer, cn, minutes, useToast } from '@barrow/ui';
import { Mic, MicOff, Square, Trash2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Voice } from '../lib/db';
import { enqueue } from '../lib/queue-core';
import { MicError, Take, dropDraft, lostDrafts, readDraft, type EndReason, type MicProblem } from '../lib/recorder';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import type { useQueue } from '../lib/useQueue';

export interface Spoken { voice: Voice; reason: EndReason; areaId: string }
/** `note`: also offers the place while you speak. Not the camera: on most phones that takes the microphone away. `part`: only the voice, for a form. */
type Purpose = 'note' | 'part';
const Ctx = createContext<(p: Purpose) => Promise<Spoken | null>>(async () => null);
/** Returns a function that opens the recorder and starts at once. It answers with the recording, or null when the person threw it away. */
export const useRecorder = () => useContext(Ctx);

const PROBLEMS: Record<MicProblem, { title: string; text: string }> = {
  refused: { title: 'The microphone is off for Barrow', text: 'Press the lock or settings sign next to the web address, allow the microphone, and try again. On an iPhone: Settings, Apps, Safari, Microphone.' },
  none: { title: 'No microphone found', text: 'Connect a headset, or type your note.' },
  busy: { title: 'The microphone is in use', text: 'End the call or close the other app, then try again.' },
  unsupported: { title: 'This browser cannot record', text: 'Open Barrow in Chrome, Safari or Firefox with an address that starts with https, or type your note.' },
};

export function RecorderProvider({ queue, children }: { queue: ReturnType<typeof useQueue>; children: ReactNode }) {
  const { me, site } = useSite();
  const { toast } = useToast();
  const [open, setOpen] = useState<{ purpose: Purpose; answer: (s: Spoken | null) => void } | null>(null);
  const start = useCallback((purpose: Purpose) => new Promise<Spoken | null>((answer) => setOpen({ purpose, answer })), []);

  // A page that closed while somebody was speaking leaves its recording here. It becomes a note, so nothing that was said is lost.
  const { reload, flush } = queue;
  useEffect(() => {
    void (async () => {
      let found = 0;
      for (const d of await lostDrafts(me.user.id)) {
        const v = await readDraft(d.id);
        if (v) {
          const { draft, ...voice } = v;
          await enqueue({ userId: d.userId, companyId: d.companyId, photos: [], voice, item: { kind: 'note', body: createNoteBody.parse({ idempotencyKey: d.id, clientCreatedAt: draft.startedAt, siteId: d.siteId, noteDate: d.noteDate, hasVoice: true }) } });
          found++;
        }
        await dropDraft(d.id);
      }
      if (!found) return;
      toast({ title: 'We kept your recording', description: 'The app closed while you were speaking. It is saved as a note.', tone: 'info', duration: 10000 });
      await reload();
      void flush();
    })();
  }, [me.user.id, reload, flush, toast]);

  return (
    <Ctx.Provider value={start}>
      {children}
      {open ? <Screen key={site.id} purpose={open.purpose} onDone={(s) => { setOpen(null); open.answer(s); }} /> : null}
    </Ctx.Provider>
  );
}

const BARS = 32;
function Screen({ purpose, onDone }: { purpose: Purpose; onDone: (s: Spoken | null) => void }) {
  const { me, site } = useSite();
  const { today } = useCompany();
  const [take, setTake] = useState<Take | null>(null);
  const [problem, setProblem] = useState<MicProblem | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [quiet, setQuiet] = useState(false);
  const [sure, setSure] = useState(false);
  const [areaId, setArea] = useState('');
  const bars = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const now = useRef({ areaId, onDone });
  now.current = { areaId, onDone };
  const thrown = useRef(false);

  const begin = useCallback(async () => {
    setProblem(null);
    try {
      const t = await Take.start({ userId: me.user.id, companyId: site.companyId, siteId: site.id, noteDate: today });
      navigator.vibrate?.(60);
      setTake(t);
      void t.ended.then(async (reason) => {
        if (thrown.current) { await dropDraft(t.id); return now.current.onDone(null); }
        const voice = await t.voice();
        if (!voice) { await dropDraft(t.id); setTake(null); return setProblem('busy'); }
        navigator.vibrate?.([40, 60, 40]);
        now.current.onDone({ voice, reason, areaId: now.current.areaId });
      });
    } catch (e) {
      setProblem(e instanceof MicError ? e.problem : 'unsupported');
    }
  }, [me.user.id, site.companyId, site.id, today]);
  const once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; void begin(); }, [begin]);

  useEffect(() => {
    if (!take) return;
    let warned = false;
    let heard = performance.now();
    const history = new Array<number>(BARS).fill(0);
    const t = setInterval(() => {
      const s = take.seconds();
      setSeconds(s);
      if (!warned && s >= RECORDING_LIMITS.warnSeconds) { warned = true; navigator.vibrate?.([120, 80, 120]); }
      const l = take.level();
      if (l > 0.02) heard = performance.now();
      setQuiet(performance.now() - heard > 4000);
      history.push(l); history.shift();
      bars.current?.childNodes.forEach((b, i) => { (b as HTMLElement).style.height = `${Math.max(6, history[i]! * 100)}%`; });
    }, 90);
    return () => clearInterval(t);
  }, [take]);

  const left = RECORDING_LIMITS.maxSeconds - seconds;
  const ending = seconds >= RECORDING_LIMITS.warnSeconds;
  const discard = () => { if (seconds > 5 && !sure) return setSure(true); thrown.current = true; void take?.stop(); };
  return (
    <FullScreen onOpenAutoFocus={(e) => { e.preventDefault(); heading.current?.focus(); }} className="mx-auto flex max-w-md flex-col bg-surface-page px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)] text-fg">
      {problem ? (
        <div className="flex flex-1 flex-col justify-center gap-4">
          <span className="flex size-14 items-center justify-center rounded-pill bg-warning-tint text-warning-tint-fg"><MicOff aria-hidden className="size-6.5" /></span>
          <FullScreenTitle className="text-2xl leading-tight font-semibold">{PROBLEMS[problem].title}</FullScreenTitle>
          <p className="text-lg">{PROBLEMS[problem].text}</p>
          <Button size="tap" onClick={() => void begin()}>Try again</Button>
          <Button size="tap" variant="secondary" onClick={() => onDone(null)}>Go back</Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <FullScreenTitle ref={heading} tabIndex={-1} className="flex items-center gap-2 text-xl font-semibold outline-none">{take ? <><span aria-hidden className="size-4 rounded-pill bg-danger" />Recording</> : 'Allow the microphone'}</FullScreenTitle>
            <Button size="tap" variant="ghost" onClick={() => (take ? discard() : onDone(null))}><X aria-hidden className="size-icon-md" />Cancel</Button>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6">
            <p role="timer" aria-label={`${Math.floor(seconds)} seconds`} className={cn('text-timer leading-none font-semibold tabular-nums', ending && 'text-warning-tint-fg')}>{minutes(seconds)}</p>
            <div ref={bars} aria-hidden className="flex h-14 w-full items-center gap-1">{Array.from({ length: BARS }, (_, i) => <span key={i} className="min-h-1 flex-1 rounded-pill bg-brand" />)}</div>
            <p role="status" className="min-h-14 text-center text-lg">{!take ? 'Then speak.' : ending ? `${Math.ceil(left)} seconds left. It is saved by itself.` : quiet ? 'We cannot hear you. Hold the phone closer.' : 'Speak now. It hears you.'}</p>
          </div>
          {purpose === 'note' && take ? (
            <div role="group" aria-label="Place, if it matters" className="-mx-5 mb-5 flex shrink-0 gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
                {site.areas.map((a) => <Button key={a.id} variant={areaId === a.id ? 'primary' : 'secondary'} aria-pressed={areaId === a.id} onClick={() => setArea(areaId === a.id ? '' : a.id)}>{a.name}</Button>)}
            </div>
          ) : null}
          {sure ? (
            <div role="alertdialog" aria-label="Throw this recording away?" className="flex flex-col gap-3">
              <p className="text-center text-lg font-medium">Throw this recording away?</p>
              <div className="fam-ask-answers">
                <Button size="tap" className="h-auto px-3" onClick={() => setSure(false)}>No, keep speaking</Button>
                <Button size="tap" variant="danger" className="h-auto px-3" onClick={discard}><Trash2 aria-hidden className="size-icon-md shrink-0" />Yes, throw away</Button>
              </div>
            </div>
          ) : (
            <Button variant="danger" className="h-main w-full gap-3 rounded-lg text-xl font-semibold" disabled={!take} onClick={() => void take?.stop()}><Square aria-hidden className="size-icon-lg fill-current" />{purpose === 'note' ? 'Stop and save' : 'Stop'}</Button>
          )}
        </>
      )}
    </FullScreen>
  );
}

/** For forms: say it instead of writing it. Shows the recording once there is one. */
export function VoiceField({ value, onChange, label, quiet }: { value: Voice | null; onChange: (v: Voice | null) => void; label: string; /** Not the main way on this screen. */ quiet?: boolean }) {
  const record = useRecorder();
  const url = useMemo(() => (value ? URL.createObjectURL(new Blob([value.data], { type: value.type })) : null), [value]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (value && url) return (
    <div className="flex items-center gap-1 rounded-md bg-surface-inset p-2">
      <VoicePlayer className="min-w-0 flex-1" src={url} seconds={value.seconds} label="Your recording" />
      <IconButton size="tap" label="Remove the recording" onClick={() => { void dropDraft(value.clientRecordingId); onChange(null); }}><Trash2 aria-hidden className="size-icon-md" /></IconButton>
    </div>
  );
  return <Button size="tap" block variant={quiet ? 'secondary' : 'tint'} className={quiet ? '' : 'h-tap text-lg'} onClick={() => void record('part').then((s) => s && onChange(s.voice))}><Mic aria-hidden className="size-icon-lg" />{label}</Button>;
}
