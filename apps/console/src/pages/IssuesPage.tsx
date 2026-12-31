import { ISSUE_KIND_LABELS, OUTCOMES, OUTCOME_LABELS, allWords, timeAgo, whenLabel, type Issue, type IssueDetail, type Outcome } from '@barrow/shared';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Badge, Button, Card, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Field, FileList, Input, OptionSelect, PriorityBadge, Sheet, SheetContent, SheetDescription, SheetTitle, StatusChip, Textarea, Timeline, TimelineItem, ToggleGroup, ToggleGroupItem, Unsaved, useFormErrors,
} from '@barrow/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CircleCheck, Hammer, MessageSquare, Phone, Share2, StickyNote, Trash2, TriangleAlert, UserRound } from 'lucide-react';
import * as React from 'react';
import { useNavigate, useParams } from 'react-router';
import { api, photoUrl } from '../api/client';
import { useAction } from '../api/hooks';
import { Filter, Loaded, PageHeader, Photos } from '../components/common';
import { Voice } from '../components/Voice';
import { useCompany } from '../session';
import { usePeople } from '../usePeople';
import { ShareIssue } from './ChatPage';
import { ISSUE_ICONS, kindOptions, priorityOptions } from './shared';

const PAGE = 25;
export function IssuesPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { companyId, siteId } = useCompany();
  const [view, setView] = React.useState<'open' | 'closed'>('open');
  const [f, setF] = React.useState({ q: '', kind: '', priority: '', owner: '' });
  const [page, setPage] = React.useState(0);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setPage(0); };
  const q = React.useDeferredValue(f.q);
  React.useEffect(() => setPage(0), [siteId]);
  const issues = useQuery({
    queryKey: ['issues', companyId, siteId, view, { ...f, q }, page], placeholderData: keepPreviousData,
    queryFn: () => api<{ total: number; items: Issue[] }>('/v1/issues', { query: { siteId, ...f, q, ...(view === 'open' ? { openOnly: true, sort: 'priority' } : { status: 'closed' }), limit: PAGE, offset: page * PAGE } }),
  });
  return (
    <>
      <PageHeader title="Issues"><ToggleGroup type="single" track aria-label="Show" value={view} onValueChange={(v) => { if (v) { setView(v as typeof view); setPage(0); } }}><ToggleGroupItem value="open" variant="view" className="h-control-sm px-4">Open</ToggleGroupItem><ToggleGroupItem value="closed" variant="view" className="h-control-sm px-4">Done</ToggleGroupItem></ToggleGroup></PageHeader>
      <div className="mb-4.5 flex flex-wrap gap-2">
        <Input type="search" aria-label="Find in issues" placeholder="Word, name or place" value={f.q} onChange={(e) => set('q')(e.target.value)} className="sm:max-w-xs min-w-52 flex-1" />
        <Filter label="Kind" allLabel="Every kind" value={f.kind} onValueChange={set('kind')} options={kindOptions} /><Filter label="How soon" allLabel="Any time" value={f.priority} onValueChange={set('priority')} options={priorityOptions} />
        <Filter label="Who fixes it" allLabel="Anybody" value={f.owner} onValueChange={set('owner')} options={[{ value: 'me', label: 'Me' }, { value: 'none', label: 'Nobody yet' }]} />
      </div>
      <Loaded query={issues} empty={{ when: (d) => !d.items.length, title: view === 'open' ? 'Nothing is open' : 'Nothing found', text: view === 'open' ? 'New issues show up here at once.' : undefined }}>
        {(d) => (
          <>
            <Card className="overflow-hidden"><ul className="divide-y divide-border">
              {d.items.map((i) => {
                const Icon = ISSUE_ICONS[i.kind];
                return (
                  <li key={i.id}><button type="button" onClick={() => nav(`/issues/${i.id}`)} className="grid w-full items-center gap-x-5 gap-y-1.5 px-3.5 py-2.5 text-left transition-colors duration-fast ease-standard hover:bg-surface-page focus-visible:-outline-offset-3 sm:grid-cols-[3.25rem_minmax(0,1fr)_12rem]">
                      {i.photos[0] ? <img src={photoUrl(i.photos.at(-1)!.url)} alt="" className="hidden aspect-square w-full rounded-md object-cover sm:block" /> : <span className="hidden aspect-square items-center justify-center rounded-md bg-surface-inset sm:flex"><Icon aria-hidden className="size-icon-lg text-fg-secondary" /></span>}
                      <span className="flex min-w-0 flex-col gap-1"><span className="flex flex-wrap items-center gap-2"><strong>{ISSUE_KIND_LABELS[i.kind]}</strong><span className="text-fg-secondary">{[siteId ? null : i.siteName, i.areaName].filter(Boolean).join(', ')}</span></span><span dir="auto" className="line-clamp-2">{allWords(i.text, i.recordings.find((r) => r.stage === 'before')) || 'Voice recording'}</span>{i.status === 'closed' ? <span dir="auto" className="line-clamp-1 text-sm font-medium text-success-tint-fg">{OUTCOME_LABELS[i.outcome!]}: {allWords(i.doneNote ?? '', i.recordings.find((r) => r.stage === 'after')) || 'Voice recording'}</span> : null}</span>
                      <span className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-start">{i.status === 'closed' ? <StatusChip status="closed" /> : <span className="flex flex-wrap gap-1.5"><PriorityBadge priority={i.priority} />{i.status === 'in_progress' ? <StatusChip status="in_progress" /> : null}</span>}<span className="flex items-center gap-1.5 text-sm text-fg-secondary"><UserRound aria-hidden className="size-icon-sm" />{i.ownerName ?? 'Nobody yet'}</span><span className="text-sm text-fg-muted">{timeAgo(i.closedAt ?? i.createdAt)}</span></span>
                  </button></li>
                );
              })}
            </ul></Card>
            {d.total > PAGE ? <div className="mt-4 flex items-center justify-between"><Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Back</Button><span className="text-sm text-fg-secondary">{page * PAGE + 1} to {Math.min(d.total, (page + 1) * PAGE)} of {d.total}</span><Button variant="secondary" disabled={(page + 1) * PAGE >= d.total} onClick={() => setPage(page + 1)}>Next</Button></div> : null}
          </>
        )}
      </Loaded>
      {id ? <IssueSheet id={id} onClose={() => nav('/issues')} /> : null}
    </>
  );
}

const EVENTS = {
  reported: { icon: TriangleAlert, say: () => 'Reported' }, from_note: { icon: StickyNote, say: () => 'Made from a note' }, owner: { icon: UserRound, say: (d: any) => `Given to ${d.ownerName}` },
  status: { icon: Hammer, say: (d: any) => (d.to === 'in_progress' ? 'Started fixing' : 'Put back to open') }, comment: { icon: MessageSquare, say: () => 'Comment' },
  closed: { icon: CircleCheck, say: (d: any) => `Done: ${OUTCOME_LABELS[d.outcome as Outcome] ?? ''}` }, shared: { icon: Share2, say: (d: any) => `Shared in ${d.roomName ?? 'site chat'}` },
} as const;

export function IssueSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['issue', id], queryFn: () => api<IssueDetail>(`/v1/issues/${id}`), refetchInterval: (query) => (query.state.data?.recordings.some((r) => ['waiting', 'working'].includes(r.state)) ? 5000 : false) });
  return <Sheet open onOpenChange={(o) => !o && onClose()}><SheetContent className="max-w-2xl"><SheetTitle className="pr-12 text-2xl">{q.data ? ISSUE_KIND_LABELS[q.data.kind] : 'Issue'}</SheetTitle><SheetDescription className="sr-only">Details, photos and what happened</SheetDescription><div className="mt-3"><Loaded query={q}>{(i) => <Body i={i} onGone={onClose} />}</Loaded></div></SheetContent></Sheet>;
}

function Body({ i, onGone }: { i: IssueDetail; onGone: () => void }) {
  const { can, timeZone } = useCompany();
  const people = usePeople(i.siteId);
  const [text, setText] = React.useState('');
  const [open, setOpen] = React.useState<'close' | 'share' | 'remove' | null>(null);
  const refresh = ['issue', 'issues'];
  const owner = useAction((ownerUserId: string) => api(`/v1/issues/${i.id}/owner`, { method: 'POST', body: { ownerUserId } }), { done: 'Saved', refresh });
  const status = useAction((s: string) => api(`/v1/issues/${i.id}/status`, { method: 'POST', body: { status: s } }), { refresh });
  const say = useAction((t: string) => api(`/v1/issues/${i.id}/comments`, { method: 'POST', body: { text: t } }), { refresh, then: () => setText('') });
  const remove = useAction(() => api(`/v1/issues/${i.id}`, { method: 'DELETE' }), { done: 'Issue removed', refresh, then: onGone });
  const live = i.status !== 'closed';
  const voice = (stage: 'before' | 'after') => i.recordings.find((r) => r.stage === stage);
  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap gap-1.5"><StatusChip status={i.status} />{live ? <PriorityBadge priority={i.priority} /> : null}<Badge>{i.siteName}{i.areaName ? `, ${i.areaName}` : ''}</Badge></p>
      {i.text ? <p dir="auto" className="text-lg whitespace-pre-wrap">{i.text}</p> : null}
      {voice('before') ? <Voice recording={voice('before')!} by={i.reporterName} edit /> : null}
      <Photos size="wide" photos={i.photos.filter((p) => p.stage === 'before')} about={i.text} />
      <FileList files={i.files} about={i.text} link={photoUrl} />
      <p className="text-fg-secondary">Reported by <strong className="text-fg">{i.reporterName}</strong>{i.reporterEmployer ? `, ${i.reporterEmployer}` : ''}. {whenLabel(i.createdAt, timeZone)}.{i.reporterPhone ? <a className="ml-2 inline-flex items-center gap-1 font-medium whitespace-nowrap text-link" href={`tel:${i.reporterPhone.replace(/\s/g, '')}`}><Phone aria-hidden className="size-icon-sm" />{i.reporterPhone}</a> : null}</p>
      {live ? (
        <Card className="flex flex-col gap-4 p-4">
          <Field label="Who fixes it"><OptionSelect value={i.ownerUserId ?? ''} placeholder="Choose a person" onValueChange={(v) => v && owner.mutate(v)} options={people.options} /></Field>
          <div className="flex flex-wrap gap-2"><Button onClick={() => setOpen('close')}><CircleCheck aria-hidden className="size-icon-md" />It is done</Button>{i.status === 'open' ? <Button variant="secondary" loading={status.isPending} onClick={() => status.mutate('in_progress')}><Hammer aria-hidden className="size-icon-md" />Start</Button> : <Button variant="secondary" loading={status.isPending} onClick={() => status.mutate('open')}>Put back to open</Button>}<Button variant="secondary" onClick={() => setOpen('share')}><Share2 aria-hidden className="size-icon-md" />Share in chat</Button></div>
        </Card>
      ) : (
        <Card className="flex flex-col gap-3 border-0 bg-success-tint p-4"><h3 className="flex items-center gap-2 text-xl leading-tight font-semibold text-success-tint-fg"><CircleCheck aria-hidden className="size-icon-lg" />{OUTCOME_LABELS[i.outcome!]}</h3>{i.doneNote ? <p dir="auto" className="text-lg whitespace-pre-wrap">{i.doneNote}</p> : null}{voice('after') ? <Voice recording={voice('after')!} by={i.closedByName ?? 'the owner'} edit /> : null}<Photos size="wide" photos={i.photos.filter((p) => p.stage === 'after')} about={`After the fix: ${i.doneNote}`} /><p className="text-sm text-fg-secondary">{i.closedByName}. {whenLabel(i.closedAt!, timeZone)}</p></Card>
      )}
      <section>
        <h3 className="mb-3 text-xl font-semibold">What happened</h3>
        <Timeline>{i.events.map((e, n) => { const v = EVENTS[e.type]; return <TimelineItem key={e.id} icon={v.icon} tone={e.type === 'closed' ? 'success' : 'neutral'} title={v.say(e.data)} time={whenLabel(e.createdAt, timeZone)} dateTime={e.createdAt} last={n === i.events.length - 1}>{typeof e.data.text === 'string' ? <p className="text-md text-fg">{e.data.text}</p> : null}<p>{e.actorName}</p></TimelineItem>; })}</Timeline>
        <Unsaved when={!!text.trim()} />
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) say.mutate(text.trim()); }}><Input aria-label="Add a comment" placeholder="Add a comment" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /><Button type="submit" variant="secondary" disabled={!text.trim()} loading={say.isPending}>Send</Button></form>
      </section>
      {can('manager') ? <Button variant="ghost" className="self-start" onClick={() => setOpen('remove')}><Trash2 aria-hidden className="size-icon-md" />Remove, this was a mistake</Button> : null}
      {open === 'close' ? <CloseIssue id={i.id} onClose={() => setOpen(null)} /> : null}
      {open === 'share' ? <ShareIssue issue={i} onClose={() => setOpen(null)} /> : null}
      <AlertDialog open={open === 'remove'} onOpenChange={(o) => !o && setOpen(null)}><AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remove this issue?</AlertDialogTitle><AlertDialogDescription>Use this only for mistakes. If it was fixed, press "It is done", so there is a record.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction variant="danger" onClick={() => remove.mutate()}>Remove</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent></AlertDialog>
    </div>
  );
}

export function CloseIssue({ id, onClose }: { id: string; onClose: () => void }) {
  const [outcome, setOutcome] = React.useState('fixed');
  const [doneNote, setNote] = React.useState('');
  const { form, showError } = useFormErrors();
  const [tried, setTried] = React.useState(false);
  const save = useAction(() => api(`/v1/issues/${id}/close`, { method: 'POST', body: { outcome, doneNote } }), { done: 'Issue closed', refresh: ['issue', 'issues'], then: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <Unsaved when={!!doneNote.trim()} />
      <form ref={form} noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (doneNote.trim()) save.mutate(); else showError(); }}>
        <DialogHeader className="mb-0"><DialogTitle>What was done?</DialogTitle><DialogDescription>The person who reported it sees this.</DialogDescription></DialogHeader>
        <Field label="Result"><OptionSelect value={outcome} onValueChange={setOutcome} options={OUTCOMES.map((o) => ({ value: o, label: OUTCOME_LABELS[o] }))} /></Field>
        <Field label="In a few words" required error={tried && !doneNote.trim() ? 'Write what was done.' : undefined}><Textarea rows={3} maxLength={1000} value={doneNote} onChange={(e) => setNote(e.target.value)} /></Field>
        <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" loading={save.isPending}>Close the issue</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>
  );
}
