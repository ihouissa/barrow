import { ISSUE_KINDS, ISSUE_KIND_LABELS, PRIORITIES, PRIORITY_LABELS, atLeast, can, dayLabel, type Note, type Priority } from '@barrow/shared';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Badge, Button, ChoiceTile, ChoiceTiles, EmptyState, Field, OptionSelect,
  FileList, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Textarea, ToggleGroup, ToggleGroupItem, Unsaved,
} from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, EyeOff, FileOutput, PenLine, StickyNote, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Back, Loaded, PinLink } from '../components/bits';
import { NoteVoice } from '../components/NoteVoice';
import { AddEvidence } from '../components/Evidence';
import { Photos } from '../components/Photos';
import { QueuePanel } from '../components/QueuePanel';
import { api, fileLink } from '../lib/api';
import { HttpError } from '../lib/http';
import { ISSUE_ICONS } from '../lib/labels';
import { useSite } from '../lib/session';
import { useOnline } from '../lib/online';
import { useQueueCtx } from '../lib/useQueue';
import { useCompany } from '../lib/useCompany';
import { useSave } from '../lib/useSave';

export function NoteDetail() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['note', id], queryFn: () => api.note(id), refetchInterval: (query) => (['waiting', 'working'].includes(query.state.data?.recording?.state ?? '') ? 5000 : false), retry: (n, e) => !(e instanceof HttpError && e.status === 404) && n < 2 });
  return (
    <div className="flex flex-col gap-4">
      <Back to="/">Notes</Back>
      {q.error instanceof HttpError && q.error.status === 404 ? <EmptyState icon={StickyNote} title="This note is not here" description="It was removed, or it is on another site." /> : <Loaded query={q}>{(n) => <Body n={n} />}</Loaded>}
    </div>
  );
}

function Body({ n }: { n: Note }) {
  const { me, role } = useSite();
  const { today } = useCompany();
  const nav = useNavigate();
  const queue = useQueueCtx();
  const online = useOnline();
  const [sheet, setSheet] = useState<'issue' | 'edit' | null>(null);
  const [removing, setRemoving] = useState(false);
  const mine = n.authorUserId === me.user.id;
  const manage = !!role && atLeast(role, 'supervisor');
  const remove = useSave(() => api.removeNote(n.id), { done: 'Note removed', refresh: ['notes'], then: () => nav('/', { replace: true }) });
  return (
    <>
      <article className="flex flex-col gap-3">
        <div>
          <h1 className="text-2xl leading-tight font-semibold">{n.authorName}</h1>
          <p className="text-fg-secondary">{n.authorEmployer ? `${n.authorEmployer}, ` : ''}{dayLabel(n.noteDate, today)}{n.editedAt ? ' (edited)' : ''}</p>
        </div>
        {n.text ? <p dir="auto" className="text-lg whitespace-pre-wrap">{n.text}</p> : null}
        {n.recording ? <NoteVoice recording={n.recording} by={n.authorName} canEdit={mine || manage} /> : null}
        <Photos photos={n.photos} about={n.text || `Note by ${n.authorName}`} />
        <FileList files={n.files} about={n.text || `Note by ${n.authorName}`} link={fileLink} />
        <p className="flex flex-wrap gap-1.5">{n.areaName ? <Badge>{n.areaName}</Badge> : null}{n.visibility === 'crew' ? <Badge tone="info"><EyeOff aria-hidden className="size-icon-sm" />Crew only</Badge> : null}</p>
        <PinLink lat={n.lat} lng={n.lng} />
      </article>
      <QueuePanel items={queue.items.filter((q) => q.remoteId === n.id)} online={online} onChange={queue.reload} onSendNow={() => void queue.flush()} />
      {mine ? <section className="flex flex-col gap-2"><h2 className="text-lg leading-tight">Add evidence</h2><AddEvidence noteId={n.id} /></section> : null}
      {n.issueId ? <Button asChild variant="secondary" size="tap" block><Link to={`/issues/${n.issueId}`}><TriangleAlert aria-hidden className="size-icon-md" />Open the issue<ArrowRight aria-hidden className="ml-auto size-icon-md" /></Link></Button>
        : mine || manage ? <Button size="tap" block onClick={() => setSheet('issue')}><TriangleAlert aria-hidden className="size-icon-md" />Turn into an issue</Button> : null}
      {mine || (role && can(role, 'note.saveAnyAsFile')) ? <Button asChild variant="secondary" size="tap" block><Link to={`/notes/send?id=${n.id}`}><FileOutput aria-hidden className="size-icon-md" />Send to Sitehand</Link></Button> : null}
      {mine || role === 'manager' ? (
        <div className="flex gap-2">
          {mine ? <Button variant="secondary" size="tap" className="flex-1 px-2" onClick={() => setSheet('edit')}><PenLine aria-hidden className="size-icon-md" />Edit</Button> : null}
          <Button variant="secondary" size="tap" className="flex-1" onClick={() => setRemoving(true)}><Trash2 aria-hidden className="size-icon-md" />Remove</Button>
        </div>
      ) : null}
      <Sheet open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)}>
        <SheetContent side="bottom" className="mx-auto max-w-md px-4">{sheet === 'issue' ? <ToIssue n={n} manage={manage} /> : <Edit n={n} onDone={() => setSheet(null)} />}</SheetContent>
      </Sheet>
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Remove this note?</AlertDialogTitle><AlertDialogDescription>The words, photos, files and recording are deleted for everybody. You cannot undo this.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction variant="danger" onClick={() => remove.mutate()}>Remove</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ToIssue({ n, manage }: { n: Note; manage: boolean }) {
  const { site } = useSite();
  const nav = useNavigate();
  const people = useQuery({ queryKey: ['people', site.id], queryFn: () => api.people(site.id), enabled: manage });
  const [kind, setKind] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [owner, setOwner] = useState('');
  const save = useSave(() => api.noteToIssue(n.id, { kind, priority, ownerUserId: owner || null }), { done: 'Now an issue', refresh: ['issues', 'notes', 'note'], then: (r) => nav(`/issues/${r.issueId}`) });
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (kind) save.mutate(); }}>
      <SheetHeader className="mb-0"><SheetTitle>Turn into an issue</SheetTitle><SheetDescription>The words, place, photos, files and recording come along.</SheetDescription></SheetHeader>
      <ChoiceTiles aria-label="What is it?" value={kind} onValueChange={(v) => v && setKind(v)}>{ISSUE_KINDS.map((k) => <ChoiceTile key={k} value={k} icon={ISSUE_ICONS[k]} label={ISSUE_KIND_LABELS[k]} />)}</ChoiceTiles>
      <PriorityPicker value={priority} onChange={setPriority} />
      {manage ? <Field label="Who fixes it?"><OptionSelect size="lg" value={owner} onValueChange={setOwner} allLabel="Decide later" options={(people.data ?? []).map((p) => ({ value: p.userId, label: `${p.name}${p.trade ? `, ${p.trade}` : ''}` }))} /></Field> : null}
      <Button type="submit" size="tap" block disabled={!kind} loading={save.isPending}>{kind ? 'Make the issue' : 'Choose what it is'}</Button>
    </form>
  );
}

export function PriorityPicker({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">How soon?</legend>
      <ToggleGroup type="single" value={value} onValueChange={(v) => v && onChange(v as Priority)} aria-label="How soon?" className="grid grid-cols-2 gap-2">
        {[...PRIORITIES].reverse().map((p) => <ToggleGroupItem key={p} value={p} className={`h-tap px-2 text-md ${p === 'urgent' ? 'data-[state=on]:bg-danger data-[state=on]:text-danger-fg data-[state=on]:hover:bg-danger' : ''}`}>{PRIORITY_LABELS[p]}</ToggleGroupItem>)}
      </ToggleGroup>
    </fieldset>
  );
}

function Edit({ n, onDone }: { n: Note; onDone: () => void }) {
  const { site } = useSite();
  const [text, setText] = useState(n.text);
  const [area, setArea] = useState(n.areaId ?? '');
  const save = useSave(() => api.editNote(n.id, { text, areaId: area || null }), { done: 'Note changed', refresh: ['notes', 'note'], then: onDone });
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Unsaved when={text !== n.text} />
      <SheetHeader className="mb-0"><SheetTitle>Edit note</SheetTitle><SheetDescription>People see that it was edited.</SheetDescription></SheetHeader>
      <Textarea aria-label="Your note" rows={5} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
      <Field label="Where?"><OptionSelect size="lg" value={area} onValueChange={setArea} allLabel="No place" options={site.areas.map((a) => ({ value: a.id, label: a.name }))} /></Field>
      <Button type="submit" size="tap" block loading={save.isPending}>Save</Button>
    </form>
  );
}
