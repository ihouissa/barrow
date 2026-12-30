import { ISSUE_KIND_LABELS, OUTCOMES, OUTCOME_LABELS, atLeast, whenLabel, type IssueDetail as Detail, type Outcome } from '@barrow/shared';
import { Badge, Button, Card, EmptyState, Field, FileList, Input, OptionSelect, PriorityBadge, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, StatusChip, Textarea, Timeline, TimelineItem, ToggleGroup, ToggleGroupItem, useFormErrors } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Hammer, MessageSquare, Phone, Send, Share2, StickyNote, TriangleAlert, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Back, Loaded, PinLink } from '../components/bits';
import { PhotoPicker, usePhotos } from '../components/PhotoPicker';
import { NoteVoice } from '../components/NoteVoice';
import { Photos } from '../components/Photos';
import { VoiceField } from '../components/Recorder';
import type { Voice } from '../lib/db';
import { dropDraft } from '../lib/recorder';
import { api, fileLink } from '../lib/api';
import { HttpError } from '../lib/http';
import { ISSUE_ICONS } from '../lib/labels';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useSave } from '../lib/useSave';

const EVENTS = {
  reported: { icon: TriangleAlert, say: () => 'Reported' }, from_note: { icon: StickyNote, say: () => 'Made from a note' }, owner: { icon: UserRound, say: (d: any) => `Given to ${d.ownerName}` },
  status: { icon: Hammer, say: (d: any) => (d.to === 'in_progress' ? 'Started fixing' : 'Put back to open') }, comment: { icon: MessageSquare, say: () => 'Said' },
  closed: { icon: CircleCheck, say: (d: any) => `Done: ${OUTCOME_LABELS[d.outcome as Outcome] ?? ''}` }, shared: { icon: Share2, say: () => 'Shared in site chat' },
} as const;

export function IssueDetail() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['issue', id], queryFn: () => api.issue(id), refetchInterval: (query) => (query.state.data?.recordings.some((r) => ['waiting', 'working'].includes(r.state)) ? 5000 : false), retry: (n, e) => !(e instanceof HttpError && e.status === 404) && n < 2 });
  return (
    <div className="flex flex-col gap-4">
      <Back to="/issues">Issues</Back>
      {q.error instanceof HttpError && q.error.status === 404 ? <EmptyState icon={TriangleAlert} title="This issue is not here" description="It was removed, or it is not yours to see." /> : <Loaded query={q}>{(i) => <Body key={i.id} i={i} />}</Loaded>}
    </div>
  );
}

function Body({ i }: { i: Detail }) {
  const { me, role } = useSite();
  const { timeZone } = useCompany();
  const [sheet, setSheet] = useState<'close' | 'owner' | null>(null);
  const [text, setText] = useState('');
  const fix = useFix();
  const manage = !!role && atLeast(role, 'supervisor');
  const works = manage || i.ownerUserId === me.user.id;
  const open = i.status !== 'closed';
  const start = useSave(() => api.setStatus(i.id, 'in_progress'), { refresh: ['issue', 'issues'] });
  const say = useSave((t: string) => api.comment(i.id, t), { refresh: ['issue'], then: () => setText('') });
  const Icon = ISSUE_ICONS[i.kind];
  const voice = (stage: 'before' | 'after') => i.recordings.find((r) => r.stage === stage);
  const before = i.photos.filter((p) => p.stage === 'before');
  const after = i.photos.filter((p) => p.stage === 'after');
  return (
    <>
      <article className="flex flex-col gap-3">
        <h1 className="flex items-center gap-2 text-2xl leading-tight font-semibold"><Icon aria-hidden className="size-icon-lg" />{ISSUE_KIND_LABELS[i.kind]}</h1>
        <p className="flex flex-wrap gap-1.5"><StatusChip status={i.status} />{open ? <PriorityBadge priority={i.priority} /> : null}{i.areaName ? <Badge>{i.areaName}</Badge> : null}</p>
        {i.text ? <p dir="auto" className="text-lg whitespace-pre-wrap">{i.text}</p> : null}
        {voice('before') ? <NoteVoice recording={voice('before')!} by={i.reporterName} canEdit={manage || i.reporterUserId === me.user.id} /> : null}
        <Photos photos={before} about={i.text} />
        <FileList files={i.files} about={i.text} link={fileLink} />
        <p className="text-sm text-fg-muted">Reported by {i.reporterName}{i.reporterEmployer ? `, ${i.reporterEmployer}` : ''}. {whenLabel(i.createdAt, timeZone)}</p>
        {i.reporterPhone && i.reporterUserId !== me.user.id ? <a href={`tel:${i.reporterPhone.replace(/\s/g, '')}`} className="inline-flex min-h-tap items-center gap-2 font-medium text-link"><Phone aria-hidden className="size-icon-md" />Call {i.reporterName.split(' ')[0]}</a> : null}
        <PinLink lat={i.lat} lng={i.lng} />
      </article>

      {!open ? (
        <Card className="flex flex-col gap-3 border-0 bg-success-tint p-4">
          <h2 className="flex items-center gap-2 text-xl leading-tight font-semibold text-success-tint-fg"><CircleCheck aria-hidden className="size-icon-lg" />{OUTCOME_LABELS[i.outcome!]}</h2>
          {i.doneNote ? <p dir="auto" className="text-lg whitespace-pre-wrap">{i.doneNote}</p> : null}
          {voice('after') ? <NoteVoice recording={voice('after')!} by={i.closedByName ?? 'the owner'} canEdit={works} /> : null}
          <Photos photos={after} about={`After the fix: ${i.doneNote}`} />
          <p className="text-sm text-fg-secondary">{i.closedByName}. {whenLabel(i.closedAt!, timeZone)}</p>
        </Card>
      ) : (
        <Card className="flex items-center gap-3 p-4">
          <UserRound aria-hidden className="size-icon-lg shrink-0" />
          <p className="min-w-0 flex-1"><span className="block text-sm text-fg-muted">Who fixes it</span><span className="block font-medium">{i.ownerUserId === me.user.id ? 'You' : (i.ownerName ?? 'Nobody yet')}</span></p>
          {manage ? <Button variant={i.ownerUserId ? 'secondary' : 'tint'} onClick={() => setSheet('owner')}>{i.ownerUserId ? 'Change' : 'Choose'}</Button> : null}
        </Card>
      )}
      {open && works ? (
        <div className="flex gap-2">
          {i.status === 'open' ? <Button variant="secondary" size="tap" className="flex-1" loading={start.isPending} onClick={() => start.mutate()}><Hammer aria-hidden className="size-icon-md" />Start</Button> : null}
          <Button size="tap" className="flex-1" onClick={() => setSheet('close')}><CircleCheck aria-hidden className="size-icon-md" />It is done</Button>
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">What happened</h2>
        <Timeline>
          {i.events.map((e, n) => {
            const v = EVENTS[e.type];
            return <TimelineItem key={e.id} icon={v.icon} tone={e.type === 'closed' ? 'success' : 'neutral'} title={v.say(e.data)} time={whenLabel(e.createdAt, timeZone)} dateTime={e.createdAt} last={n === i.events.length - 1}>{typeof e.data.text === 'string' ? <p className="text-md text-fg">{e.data.text}</p> : null}<p>{e.actorName}</p></TimelineItem>;
          })}
        </Timeline>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) say.mutate(text.trim()); }}>
          <Input size="lg" aria-label="Add a comment" placeholder="Add a comment" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" size="tap" className="w-tap px-0" aria-label="Send comment" loading={say.isPending} disabled={!text.trim()}>{say.isPending ? null : <Send aria-hidden className="size-icon-md" />}</Button>
        </form>
      </section>
      <Sheet open={sheet !== null} onOpenChange={(o) => !o && setSheet(null)}>
        <SheetContent side="bottom" className="mx-auto max-w-md px-4">{sheet === 'close' ? <Close id={i.id} fix={fix} onDone={() => setSheet(null)} /> : <Owner i={i} onDone={() => setSheet(null)} />}</SheetContent>
      </Sheet>
    </>
  );
}

/** What the person says about the fix. It lives outside the sheet: after a lost signal they can close the sheet, open it again, and send the same photos and recording. */
function useFix() {
  const [outcome, setOutcome] = useState<Outcome>('fixed');
  const [note, setNote] = useState('');
  const [voice, setVoice] = useState<Voice | null>(null);
  const photos = usePhotos();
  return { outcome, setOutcome, note, setNote, voice, setVoice, photos };
}

function Close({ id, fix: { outcome, setOutcome, note, setNote, voice, setVoice, photos }, onDone }: { id: string; fix: ReturnType<typeof useFix>; onDone: () => void }) {
  const { form, showError } = useFormErrors();
  const [tried, setTried] = useState(false);
  const said = !!note.trim() || !!voice;
  const save = useSave(async () => {
    if (voice) await api.addFixVoice(id, voice);
    for (const p of photos.photos) await api.addFixPhoto(id, p.id, p.file);
    return api.closeIssue(id, { outcome, doneNote: note });
  }, { done: 'Done. Nice work.', refresh: ['issue', 'issues'], then: () => { if (voice) void dropDraft(voice.clientRecordingId); onDone(); } });
  return (
    <form ref={form} noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (said) save.mutate(); else showError(); }}>
      <SheetHeader className="mb-0"><SheetTitle>What was done?</SheetTitle><SheetDescription>The person who reported it sees this.</SheetDescription></SheetHeader>
      <ToggleGroup type="single" aria-label="Result" value={outcome} onValueChange={(v) => v && setOutcome(v as Outcome)}>{OUTCOMES.map((o) => <ToggleGroupItem key={o} value={o} className="h-control-lg">{OUTCOME_LABELS[o]}</ToggleGroupItem>)}</ToggleGroup>
      <VoiceField value={voice} onChange={setVoice} label="Say what was done" />
      <Field label={voice ? 'Anything to add?' : 'Or write it'} error={tried && !said ? 'Say or write what was done.' : undefined}><Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <PhotoPicker value={photos} />
      <Button type="submit" size="tap" block loading={save.isPending} loadingLabel="Saving">Close the issue</Button>
    </form>
  );
}

function Owner({ i, onDone }: { i: Detail; onDone: () => void }) {
  const people = useQuery({ queryKey: ['people', i.siteId], queryFn: () => api.people(i.siteId) });
  const [who, setWho] = useState(i.ownerUserId ?? '');
  const save = useSave(() => api.setOwner(i.id, who), { refresh: ['issue', 'issues'], then: onDone });
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (who) save.mutate(); }}>
      <SheetHeader className="mb-0"><SheetTitle>Who fixes it?</SheetTitle><SheetDescription>Anybody on this site, from any trade.</SheetDescription></SheetHeader>
      <OptionSelect aria-label="Person" size="lg" placeholder="Choose a person" value={who} onValueChange={setWho} options={(people.data ?? []).map((p) => ({ value: p.userId, label: `${p.name}${p.trade ? `, ${p.trade}` : ''}` }))} />
      <Button type="submit" size="tap" block disabled={!who} loading={save.isPending}>Save</Button>
    </form>
  );
}
