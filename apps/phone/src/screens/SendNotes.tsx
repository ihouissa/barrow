import { NOTES_FILE_LIMITS, allWords, can, dayLabel, type Note } from '@barrow/shared';
import { ActionBar, Badge, Banner, Button, Card, Checkbox, EmptyState, Switch, useToast } from '@barrow/ui';
import { keepPreviousData, useInfiniteQuery, useQueries } from '@tanstack/react-query';
import { CircleCheck, Download, EyeOff, FileText, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Back, Loaded, Title } from '../components/bits';
import { api } from '../lib/api';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useSave } from '../lib/useSave';

const PAGE = 20;
const several = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const wordsOf = (n: Note) => allWords(n.text, n.recording);
/** A voice note that is not written down yet, with nothing else on it. Only its sound could go along. */
const silent = (n: Note) => !wordsOf(n) && !n.photos.length;

/** Notes leave Barrow as one file, for Sitehand. Choose, see what is in the file, then save it. */
export function SendNotes() {
  const { site, me, role } = useSite();
  const { today } = useCompany();
  const [params] = useSearchParams();
  const all = !!role && can(role, 'note.saveAnyAsFile');
  const [chosen, setChosen] = useState<string[]>(() => params.getAll('id'));
  const [step, setStep] = useState<'choose' | 'look'>('choose');
  const [sound, setSound] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const notes = useInfiniteQuery({
    queryKey: ['notes', site.id, 'send', all], initialPageParam: 0, placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => api.notes({ siteId: site.id, authorId: all ? undefined : 'me', limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, pages) => (pages.length * PAGE < last.total ? pages.length * PAGE : undefined),
  });
  // A note that the person came from can be older than the first page of the list.
  const asked = useQueries({ queries: params.getAll('id').map((id) => ({ queryKey: ['note', id], queryFn: () => api.note(id) })) }).flatMap((q) => q.data ?? []);
  const listed = notes.data?.pages.flatMap((p) => p.items) ?? [];
  const items = [...listed, ...asked.filter((n) => !listed.some((x) => x.id === n.id))];
  const mine = items.filter((n) => chosen.includes(n.id));
  const make = useSave(async () => {
    const text = JSON.stringify(await api.notesFile({ noteIds: mine.map((n) => n.id), withSound: sound }));
    return new File([text], `barrow-notes-${today}.json`, { type: 'application/json' });
  }, { refresh: [], then: setFile });
  const pick = (id: string, on: boolean) => setChosen((c) => (on ? [...c, id] : c.filter((x) => x !== id)));

  if (file) return <Ready file={file} count={mine.length} onAgain={() => { setFile(null); setStep('choose'); setChosen([]); }} />;
  if (step === 'look') return <Look notes={mine} sound={sound} onSound={setSound} busy={make.isPending} me={me.user.id} onBack={() => setStep('choose')} onSave={() => make.mutate()} />;
  const full = mine.length >= NOTES_FILE_LIMITS.maxNotes;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Back to="/">Notes</Back>
      <Title>Send to Sitehand</Title>
      <p className="text-fg-secondary">Choose notes. They go in one file that you open in Sitehand, to make a quote.{all ? '' : ' You can choose your own notes. A supervisor can choose all notes.'}</p>
      <Loaded query={notes}>
        {() => !items.length ? <EmptyState icon={StickyNote} title={all ? 'No notes yet' : 'You have no notes on this site'} description="Speak or type a note first." /> : (
          <>
            {[...new Set(items.map((n) => n.noteDate))].map((day) => (
              <section key={day}>
                <h2 className="text-lg leading-tight">{dayLabel(day, today)}</h2>
                <ul className="divide-y divide-border">{items.filter((n) => n.noteDate === day).map((n) => <li key={n.id}><Pick note={n} on={chosen.includes(n.id)} off={full && !chosen.includes(n.id)} onPick={(on) => pick(n.id, on)} /></li>)}</ul>
              </section>
            ))}
            {notes.hasNextPage ? <Button variant="secondary" size="tap" loading={notes.isFetchingNextPage} onClick={() => void notes.fetchNextPage()}>Show older notes</Button> : null}
          </>
        )}
      </Loaded>
      <ActionBar><Button disabled={!mine.length} onClick={() => { setStep('look'); window.scrollTo(0, 0); }}>{mine.length ? `Next: look at ${several(mine.length, 'note')}` : 'Choose a note'}</Button></ActionBar>
      {full ? <p role="status" className="text-sm text-fg-muted">One file holds up to {NOTES_FILE_LIMITS.maxNotes} notes.</p> : null}
    </div>
  );
}

function Pick({ note: n, on, off, onPick }: { note: Note; on: boolean; off: boolean; onPick: (on: boolean) => void }) {
  return (
    <label className={`flex min-h-tap items-start gap-3 py-3 ${off ? 'opacity-50' : ''}`}>
      <Checkbox className="mt-0.5" checked={on} disabled={off} onCheckedChange={(v) => onPick(v === true)} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span dir="auto" className="line-clamp-3">{wordsOf(n) || (n.recording ? 'Voice note, no words yet' : 'Photo note')}</span>
        <span className="text-sm text-fg-muted">{[n.authorName, n.areaName, n.photos.length ? several(n.photos.length, 'photo') : null].filter(Boolean).join(', ')}</span>
      </span>
      {n.photos[0] ? <img src={n.photos[0].url} alt="" loading="lazy" className="size-12 shrink-0 rounded-sm object-cover" /> : null}
    </label>
  );
}

/** What is in the file, before it leaves. */
function Look({ notes, sound, onSound, busy, me, onBack, onSave }: { notes: Note[]; sound: boolean; onSound: (on: boolean) => void; busy: boolean; me: string; onBack: () => void; onSave: () => void }) {
  const names = [...new Set(notes.map((n) => n.authorName))];
  const photos = notes.reduce((n, x) => n + x.photos.length, 0);
  const voices = notes.filter((n) => n.recording);
  const unread = voices.filter((n) => n.recording!.words && !n.recording!.editedBy).length;
  const crew = notes.filter((n) => n.visibility === 'crew').length;
  const left = notes.reduce((n, x) => n + x.files.length, 0);
  const stop = !sound && notes.some(silent);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Button variant="ghost" className="-ml-3 self-start px-3 text-link" onClick={onBack}>Change the choice</Button>
      <Title>What is in the file</Title>
      <Card className="p-4">
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>{several(notes.length, 'note')}, with the words, the place, the day and the site</li>
          <li>{names.length === 1 && notes[0].authorUserId === me ? 'Your name' : `${names.length === 1 ? 'The name' : 'The names'} of ${names.join(', ')}`}{notes.some((n) => n.authorEmployer) ? ', and their employer' : ''}</li>
          <li>{photos ? several(photos, 'photo') : 'No photos'}</li>
          {voices.length ? <li>{sound ? `The sound of ${several(voices.length, 'voice note')}, and the words` : `The words of ${several(voices.length, 'voice note')}, without the sound`}{unread ? '. A computer wrote these words down' : ''}</li> : null}
        </ul>
        <p className="mt-3 text-sm text-fg-secondary">Not in the file: your position{left ? ` and the ${left === 1 ? 'video or document' : `${left} videos and documents`} on these notes` : ', videos and documents'}.</p>
      </Card>
      {voices.length ? <Switch label="Add the sound of the voice notes" hint="People can then hear the voice." checked={sound} onCheckedChange={onSound} /> : null}
      {crew ? <Banner tone="warning" icon={EyeOff} title={crew === 1 ? 'One note is for the crew only' : `${crew} notes are for the crew only`}><p>In the file, anybody can read {crew === 1 ? 'it' : 'them'}.</p></Banner> : null}
      <Banner tone="warning" title="The file leaves Barrow"><p>Anybody who has it can read it, and Barrow cannot take it back. The change log keeps your name and which notes you saved.</p></Banner>
      {stop ? <p role="alert" className="text-danger-tint-fg">A voice note has no words yet. Wait a moment, or add the sound.</p> : null}
      <section><h2 className="text-lg leading-tight">The notes</h2>
        <ul className="divide-y divide-border">{notes.map((n) => (
          <li key={n.id} className="flex flex-col gap-2 py-3">
            <p dir="auto" className="whitespace-pre-wrap">{wordsOf(n) || (n.recording ? 'Voice note, no words yet' : 'Photo note')}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-sm text-fg-muted">{[n.authorName, n.areaName].filter(Boolean).join(', ')}{n.visibility === 'crew' ? <Badge tone="info"><EyeOff aria-hidden className="size-icon-sm" />Crew only</Badge> : null}</p>
            {n.photos.length ? <div className="flex flex-wrap gap-1.5">{n.photos.map((p, i) => <img key={p.id} src={p.url} alt={`Photo ${i + 1} in the file`} className="size-16 rounded-sm object-cover" />)}</div> : null}
          </li>))}</ul>
      </section>
      <ActionBar><Button loading={busy} loadingLabel="Making the file" disabled={stop} onClick={onSave}><FileText aria-hidden className="size-icon-md" />Make the file</Button></ActionBar>
    </div>
  );
}

function Ready({ file, count, onAgain }: { file: File; count: number; onAgain: () => void }) {
  const { toast } = useToast();
  // An iPhone keeps a file only through its share sheet when the app is on the home screen. Other devices save it directly.
  const share = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const save = async () => {
    if (share) { try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    const href = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href, download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
    toast({ title: 'Saved', description: 'Look in your downloads.', tone: 'success' });
  };
  return (
    <div className="flex flex-1 flex-col gap-4">
      <Back to="/">Notes</Back>
      <Title>The file is ready</Title>
      <Card role="status" className="flex items-center gap-3 p-4"><CircleCheck aria-hidden className="size-icon-md shrink-0" /><span className="min-w-0"><span className="block font-medium break-all">{file.name}</span><span className="text-sm text-fg-muted">{several(count, 'note')}, {size(file.size)}</span></span></Card>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5">
        <li>Save the file{share ? '. Choose “Save to Files”' : ''}.</li>
        <li>Open Sitehand and go to <b>Walks</b>.</li>
        <li>Press <b>Open notes</b> and choose this file.</li>
      </ol>
      <p className="text-fg-secondary">Delete the file when you do not need it any more.</p>
      <Button variant="ghost" className="-ml-3 self-start px-3 text-link" onClick={onAgain}>Choose other notes</Button>
      <ActionBar><Button onClick={() => void save()}><Download aria-hidden className="size-icon-md" />Save the file</Button></ActionBar>
    </div>
  );
}
