import { allWords, clock, dayLabel, type Note } from '@barrow/shared';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Badge, Button, Card, DayInput, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, FileList, Input, OptionSelect, Switch, Textarea, Unsaved } from '@barrow/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { EyeOff, PenLine, Trash2, TriangleAlert } from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate } from 'react-router';
import { api, photoUrl } from '../api/client';
import { useAction } from '../api/hooks';
import { Filter, Loaded, PageHeader, Photos } from '../components/common';
import { Voice } from '../components/Voice';
import { useCompany } from '../session';
import { usePeople } from '../usePeople';
import { kindOptions, priorityOptions } from './shared';

const PAGE = 24;

export function NotesPage() {
  const { companyId, site, siteId, sites, can, timeZone, today } = useCompany();
  const [f, setF] = React.useState({ q: '', areaId: '', from: '', to: '', hasPhotos: '' });
  const [page, setPage] = React.useState(0);
  const [toIssue, setToIssue] = React.useState<Note | null>(null);
  const [removing, setRemoving] = React.useState<Note | null>(null);
  const [writing, setWriting] = React.useState(false);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setPage(0); };
  React.useEffect(() => { setF((x) => ({ ...x, areaId: '' })); setPage(0); }, [siteId]);
  const q = React.useDeferredValue(f.q);
  const notes = useQuery({
    queryKey: ['notes', companyId, siteId, { ...f, q }, page], placeholderData: keepPreviousData, refetchInterval: (query) => (query.state.data?.items.some((n) => n.recording && ['waiting', 'working'].includes(n.recording.state)) ? 5000 : false),
    queryFn: () => api<{ total: number; items: Note[] }>('/v1/notes', { query: { siteId, ...f, q, limit: PAGE, offset: page * PAGE } }),
  });
  const remove = useAction((id: string) => api(`/v1/notes/${id}`, { method: 'DELETE' }), { done: 'Note removed', refresh: ['notes'], then: () => setRemoving(null) });
  const filtered = Object.values(f).some(Boolean);
  return (
    <>
      <PageHeader title="Notes" note="What people said and wrote on site, by day."><Button onClick={() => setWriting(true)}><PenLine aria-hidden className="size-icon-md" />Add a note</Button></PageHeader>
      <div className="mb-4.5 flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Find in notes" placeholder="Word, name or place" value={f.q} onChange={(e) => set('q')(e.target.value)} className="sm:max-w-xs min-w-52 flex-1" />
        {site ? <Filter label="Place" allLabel="Every place" value={f.areaId} onValueChange={set('areaId')} options={site.areas.map((a) => ({ value: a.id, label: a.name }))} /> : null}
        <Filter label="Photos" allLabel="With and without photos" value={f.hasPhotos} onValueChange={set('hasPhotos')} options={[{ value: 'true', label: 'With photos' }]} />
        <label className="flex items-center gap-2 text-sm font-medium">From<Input type="date" value={f.from} onChange={(e) => set('from')(e.target.value)} className="w-40" /></label>
        <label className="flex items-center gap-2 text-sm font-medium">to<Input type="date" value={f.to} onChange={(e) => set('to')(e.target.value)} className="w-40" /></label>
        {filtered ? <Button variant="ghost" onClick={() => { setF({ q: '', areaId: '', from: '', to: '', hasPhotos: '' }); setPage(0); }}>Clear</Button> : null}
      </div>
      <Loaded query={notes} empty={{ when: (d) => !d.items.length, title: filtered ? 'Nothing found' : 'No notes yet', text: filtered ? 'Try a shorter word or more days.' : 'People add notes from the phone app. You can add one here too.' }}>
        {(d) => (
          <div className="flex flex-col gap-6">
            {[...new Set(d.items.map((n) => n.noteDate))].map((day) => (
              <section key={day} className="grid gap-x-8 gap-y-3 lg:grid-cols-[11rem_minmax(0,1fr)]">
                <h2 className="text-lg leading-tight lg:sticky lg:top-8 lg:pt-3.5 lg:self-start">{dayLabel(day, today)}</h2>
                <Card className="overflow-hidden"><ul className="divide-y divide-border">
                  {d.items.filter((n) => n.noteDate === day).map((n) => (
                    <li key={n.id} className="grid gap-4 p-3.5 sm:grid-cols-[minmax(0,1fr)_14rem]">
                      <div className="flex flex-col gap-2 sm:col-start-1">
                        <p><span className="font-medium">{n.authorName}</span><span className="text-fg-muted">{n.authorEmployer ? `, ${n.authorEmployer}` : ''}, {clock(n.createdAt, timeZone)}{n.editedAt ? ' (edited)' : ''}</span></p>
                        {n.text ? <p dir="auto" className="max-w-prose whitespace-pre-wrap">{n.text}</p> : null}
                        {n.recording ? <div className="max-w-prose"><Voice recording={n.recording} by={n.authorName} edit /></div> : null}
                        <FileList files={n.files} about={n.text || `Note by ${n.authorName}`} link={photoUrl} className="max-w-prose" />
                        <p className="flex flex-wrap gap-1.5">{siteId ? null : <Badge>{n.siteName}</Badge>}{n.areaName ? <Badge>{n.areaName}</Badge> : null}{n.visibility === 'crew' ? <Badge tone="info"><EyeOff aria-hidden className="size-icon-sm" />Crew only</Badge> : null}</p>
                        <div className="mt-auto flex flex-wrap gap-2 pt-1">
                          {n.issueId ? <Button asChild size="sm" variant="secondary"><Link to={`/issues/${n.issueId}`}><TriangleAlert aria-hidden className="size-icon-sm" />Open the issue</Link></Button> : <Button size="sm" variant="secondary" onClick={() => setToIssue(n)}><TriangleAlert aria-hidden className="size-icon-sm" />Turn into an issue</Button>}
                          {can('manager') ? <Button size="sm" variant="ghost" onClick={() => setRemoving(n)}><Trash2 aria-hidden className="size-icon-sm" />Remove</Button> : null}
                        </div>
                      </div>
                      {n.photos.length ? <div className="sm:col-start-2 sm:row-start-1"><Photos photos={n.photos} about={n.text || `Note by ${n.authorName}`} /></div> : null}
                    </li>
                  ))}
                </ul></Card>
              </section>
            ))}
            {d.total > PAGE ? <div className="flex items-center justify-between"><Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Newer</Button><span className="text-sm text-fg-secondary">{page * PAGE + 1} to {Math.min(d.total, (page + 1) * PAGE)} of {d.total}</span><Button variant="secondary" disabled={(page + 1) * PAGE >= d.total} onClick={() => setPage(page + 1)}>Older</Button></div> : null}
          </div>
        )}
      </Loaded>
      {toIssue ? <ToIssue note={toIssue} onClose={() => setToIssue(null)} /> : null}
      {writing ? <WriteNote siteId={siteId ?? sites.find((s) => s.status === 'active')?.id ?? ''} onClose={() => setWriting(false)} /> : null}
      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}><AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remove this note by {removing?.authorName}?</AlertDialogTitle><AlertDialogDescription>The words, photos, files and recording are deleted for everybody. You cannot undo this.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction variant="danger" onClick={() => remove.mutate(removing!.id)}>Remove</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent></AlertDialog>
    </>
  );
}

export function ToIssue({ note, onClose }: { note: Note; onClose: () => void }) {
  const nav = useNavigate();
  const people = usePeople(note.siteId);
  const [f, setF] = React.useState({ kind: '', priority: 'normal', ownerUserId: '' });
  const save = useAction(() => api<{ issueId: string }>(`/v1/notes/${note.id}/issue`, { method: 'POST', body: { ...f, ownerUserId: f.ownerUserId || null } }), { done: 'Now an issue', refresh: ['notes', 'issues'], then: (r) => { onClose(); nav(`/issues/${r.issueId}`); } });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <form onSubmit={(e) => { e.preventDefault(); if (f.kind) save.mutate(); }} className="flex flex-col gap-4">
        <DialogHeader className="mb-0"><DialogTitle>Turn into an issue</DialogTitle><DialogDescription>The words, place, photos, files and recording come along. {note.authorName} stays the person who reported it.</DialogDescription></DialogHeader>
        <p className="line-clamp-4 rounded-md bg-surface-inset p-3">{allWords(note.text, note.recording) || (note.recording ? 'Voice note' : 'Photo note')}</p>
        <Field label="What is it?" required><OptionSelect value={f.kind} onValueChange={(kind) => setF({ ...f, kind })} placeholder="Choose" options={kindOptions} /></Field>
        <Field label="How soon?"><OptionSelect value={f.priority} onValueChange={(priority) => setF({ ...f, priority })} options={priorityOptions} /></Field>
        <Field label="Who fixes it?"><OptionSelect value={f.ownerUserId} allLabel="Decide later" onValueChange={(ownerUserId) => setF({ ...f, ownerUserId })} options={people.options} /></Field>
        <DialogFooter className="mt-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!f.kind} loading={save.isPending}>Make the issue</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>
  );
}

function WriteNote({ siteId, onClose }: { siteId: string; onClose: () => void }) {
  const { sites, today } = useCompany();
  const [f, setF] = React.useState({ siteId, areaId: '', text: '', noteDate: today, crew: false });
  const key = React.useRef(crypto.randomUUID());
  const areas = sites.find((s) => s.id === f.siteId)?.areas ?? [];
  const save = useAction(() => api('/v1/notes', { method: 'POST', body: { idempotencyKey: key.current, clientCreatedAt: new Date().toISOString(), siteId: f.siteId, areaId: f.areaId || null, text: f.text, noteDate: f.noteDate, visibility: f.crew ? 'crew' : 'site' } }), { done: 'Note saved', refresh: ['notes'], then: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <Unsaved when={!!f.text.trim()} />
      <form onSubmit={(e) => { e.preventDefault(); if (f.text.trim()) save.mutate(); }} className="flex flex-col gap-4">
        <DialogHeader className="mb-0"><DialogTitle>New note</DialogTitle><DialogDescription>To speak a note or add photos, use the phone app.</DialogDescription></DialogHeader>
        <Field label="Your note" required><Textarea autoFocus rows={5} maxLength={4000} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Site"><OptionSelect value={f.siteId} onValueChange={(id) => setF({ ...f, siteId: id, areaId: '' })} options={sites.filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <Field label="Place"><OptionSelect value={f.areaId} allLabel="No place" onValueChange={(areaId) => setF({ ...f, areaId })} options={areas.map((a) => ({ value: a.id, label: a.name }))} /></Field>
          <Field label="Day"><DayInput value={f.noteDate} onValueChange={(noteDate) => setF({ ...f, noteDate })} /></Field>
        </div>
        <Switch label="Crew only" hint="Hide this from subcontractors." checked={f.crew} onCheckedChange={(crew) => setF({ ...f, crew })} />
        <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" disabled={!f.text.trim()} loading={save.isPending}>Save note</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>
  );
}
