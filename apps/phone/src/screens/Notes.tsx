import { clock, createNoteBody, dayLabel, type Note, type Site } from '@barrow/shared';
import { ActionBar, Avatar, Badge, Button, Card, EmptyState, FileList, Input, useToast } from '@barrow/ui';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { Camera, CircleCheck, EyeOff, FileOutput, MapPin, Mic, PenLine, Search, StickyNote, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Loaded, Title } from '../components/bits';
import { AddEvidence } from '../components/Evidence';
import { Photos } from '../components/Photos';
import { useRecorder } from '../components/Recorder';
import { NoteVoice } from '../components/NoteVoice';
import { QueuePanel } from '../components/QueuePanel';
import { api, fileLink } from '../lib/api';
import { useOnline } from '../lib/online';
import { amendQueued } from '../lib/queue-core';
import { dropDraft } from '../lib/recorder';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useQueueCtx } from '../lib/useQueue';
import { useSave } from '../lib/useSave';
import { useSend } from '../lib/useSend';

const PAGE = 20;

export function NoteRow({ note, timeZone }: { note: Note; timeZone: string }) {
  return (
    <article className="flex flex-col gap-2 py-3">
      <Link to={`/notes/${note.id}`} className="flex flex-col gap-2 rounded-sm">
        <span className="flex items-center gap-2.5">
          <Avatar name={note.authorName} size="xs" aria-hidden />
          <span className="font-medium">{note.authorName}</span>
          <time dateTime={note.createdAt} className="ml-auto shrink-0 text-sm text-fg-muted">{clock(note.createdAt, timeZone)}</time>
        </span>
        {note.text ? <span dir="auto" className="whitespace-pre-wrap">{note.text}</span> : note.recording || note.photos.length || note.files.length ? <span className="sr-only">Open this note</span> : <span className="text-fg-secondary">The recording is on its way.</span>}
      </Link>
      {note.recording ? <NoteVoice recording={note.recording} by={note.authorName} brief /> : null}
      <Photos photos={note.photos} about={note.text || `Note by ${note.authorName}`} />
      <FileList files={note.files} about={note.text || `Note by ${note.authorName}`} link={fileLink} />
      {note.areaName || note.issueId || note.visibility === 'crew' ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-fg-muted">
          {note.areaName ? <span className="flex items-center gap-1"><MapPin aria-hidden className="size-icon-sm" />{note.areaName}</span> : null}
          {note.visibility === 'crew' ? <Badge tone="info"><EyeOff aria-hidden className="size-icon-sm" />Crew only</Badge> : null}
          {note.issueId ? <Badge tone="warning"><TriangleAlert aria-hidden className="size-icon-sm" />Now an issue</Badge> : null}
        </p>
      ) : null}
    </article>
  );
}

/** Home. The site day by day, with the one main action under the thumb. */
export function Notes() {
  const { site } = useSite();
  const { timeZone, today } = useCompany();
  const online = useOnline();
  const queue = useQueueCtx();
  const record = useRecorder();
  const { send, busy } = useSend();
  const { toast } = useToast();
  const { state } = useLocation() as { state: { saved?: Saved } | null };
  const [saved, setSaved] = useState<Saved | null>(state?.saved ?? null);
  // Coming from a typed note. Forget it, so a reload does not say "Saved" again.
  useEffect(() => { if (state?.saved) window.history.replaceState({ ...window.history.state, usr: null }, ''); }, [state]);
  /** Speak, stop, saved. Nothing to fill in. */
  const speak = async () => {
    setSaved(null);
    const s = await record('note');
    if (!s) return;
    const body = createNoteBody.parse({ idempotencyKey: s.voice.clientRecordingId, clientCreatedAt: new Date().toISOString(), siteId: site.id, areaId: s.areaId || null, noteDate: today, hasVoice: true });
    const r = await send({ kind: 'note', body }, [], s.voice);
    await dropDraft(s.voice.clientRecordingId); // it is in the queue or on the server now
    if (s.reason === 'interrupted') toast({ title: 'The recording stopped', description: 'A call, another app or the lock screen took the microphone. What you said is saved.', tone: 'warning', duration: 10000 });
    if (s.reason === 'limit') toast({ title: 'Three minutes are over', description: 'It is saved. Start another note to say more.', tone: 'info' });
    if (r.state === 'failed') return toast({ title: 'This was not accepted', description: `${r.error} It is still on this phone.`, tone: 'danger' });
    setSaved({ queuedId: r.queuedId, remoteId: r.state === 'sent' ? r.id : null, needsPlace: !s.areaId });
  };
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [areaId, setArea] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);

  const notes = useInfiniteQuery({
    queryKey: ['notes', site.id, q, areaId], initialPageParam: 0, enabled: online, placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => api.notes({ siteId: site.id, q, areaId, limit: PAGE, offset: pageParam }),
    // Words normally arrive over the live connection. This is for when it is down.
    refetchInterval: (query) => (query.state.data?.pages[0]?.items.some((n) => n.recording && ['waiting', 'working'].includes(n.recording.state)) ? 5000 : false),
    getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length * PAGE : undefined),
  });

  return (
    <div className="flex flex-1 flex-col gap-4">
      <Title action={<div className="-mr-3 flex">{online && !searching ? <Button asChild variant="ghost" size="tap" className="px-3 text-link"><Link to="/notes/send"><FileOutput aria-hidden className="size-icon-md" />Send</Link></Button> : null}<Button variant="ghost" size="tap" className="px-3 text-link" aria-expanded={searching} onClick={() => { setSearching(!searching); setText(''); setArea(''); }}>{searching ? <><X aria-hidden className="size-icon-md" />Close</> : <><Search aria-hidden className="size-icon-md" />Find</>}</Button></div>}>Notes</Title>
      {searching ? (
        <div className="flex flex-col gap-2">
          <Input size="lg" autoFocus type="search" aria-label="Find a note" placeholder="Word, name or place" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {site.areas.map((a) => <Button key={a.id} variant={a.id === areaId ? 'primary' : 'secondary'} className="px-4" aria-pressed={a.id === areaId} onClick={() => setArea(a.id === areaId ? '' : a.id)}>{a.name}</Button>)}
          </div>
        </div>
      ) : null}
      {saved ? <JustSaved key={saved.queuedId} saved={saved} site={site} onDone={() => setSaved(null)} /> : null}
      <QueuePanel items={queue.items} online={online} onChange={queue.reload} onSendNow={() => void queue.flush()} />
      <Loaded query={notes}>
        {(d) => {
          const items = d.pages.flatMap((p) => p.items);
          if (!items.length) return q || areaId
            ? <EmptyState icon={Search} title="Nothing found" description="Try a shorter word or another place." />
            : <EmptyState icon={StickyNote} title="No notes yet" description="Say what was done, what changed, or what the next person needs to know." />;
          const days = [...new Set(items.map((n) => n.noteDate))];
          return (
            <>
              {days.map((day) => (
                <section key={day}>
                  <h2 className="text-lg leading-tight">{dayLabel(day, today)}</h2>
                  <div className="divide-y divide-border">{items.filter((n) => n.noteDate === day).map((n) => <NoteRow key={n.id} note={n} timeZone={timeZone} />)}</div>
                </section>
              ))}
              {notes.hasNextPage ? <Button variant="secondary" size="tap" loading={notes.isFetchingNextPage} onClick={() => void notes.fetchNextPage()}>Show older notes</Button> : null}
            </>
          );
        }}
      </Loaded>
      <ActionBar>
        <Button loading={busy} loadingLabel="Saving your note" className="gap-3 text-xl" onClick={() => void speak()}>{busy ? 'Saving' : <><Mic aria-hidden className="size-icon-lg" />Speak a note</>}</Button>
        <Button asChild variant="secondary" className="text-md"><Link to="/notes/new"><PenLine aria-hidden className="size-icon-md" />Type</Link></Button>
        <Button asChild variant="secondary" className="text-md"><Link to="/notes/new?photo"><Camera aria-hidden className="size-icon-md" />Photo</Link></Button>
      </ActionBar>
    </div>
  );
}

export interface Saved { queuedId: string; remoteId: string | null; needsPlace: boolean }
/** Right after saving: the note is safe. A place, a photo, a video or a file is one more tap, or none. */
function JustSaved({ saved, site, onDone }: { saved: Saved; site: Site; onDone: () => void }) {
  const queue = useQueueCtx();
  const [placed, setPlaced] = useState(!saved.needsPlace || !site.areas.length);
  /** The note may be on the phone or already on the server. */
  const place = useSave(async (areaId: string) => {
    if (await amendQueued(saved.queuedId, { areaId })) return void (await queue.reload());
    const id = saved.remoteId ?? queue.sentAs(saved.queuedId);
    if (!id) throw new Error('not sent yet');
    await api.editNote(id, { areaId });
  }, { refresh: ['notes', 'note'], then: () => setPlaced(true) });
  return (
    <Card role="status" className="flex flex-col gap-3 border-border-strong p-4">
      <div className="flex items-center gap-2"><CircleCheck aria-hidden className="size-icon-md text-success-tint-fg" /><h2 className="flex-1 text-lg leading-tight">Note saved</h2><Button variant="ghost" className="-my-1 -mr-3" onClick={onDone}>Done</Button></div>
      {placed ? null : <div className="flex flex-col gap-2"><p className="text-sm font-medium">Where was it?</p><div role="group" aria-label="Where was it?" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">{site.areas.map((a) => <Button key={a.id} variant="secondary" disabled={place.isPending} onClick={() => place.mutate(a.id)}>{a.name}</Button>)}</div></div>}
      <div className="flex flex-col gap-2"><p className="text-sm font-medium">Add evidence, if you want</p><AddEvidence queuedId={saved.queuedId} noteId={saved.remoteId} /></div>
    </Card>
  );
}
