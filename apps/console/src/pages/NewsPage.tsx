import { NEWS_KIND_LABELS, onSite, timeAgo, whenLabel, type NewsKind, type NewsStats, type NewsTemplate, type Role } from '@barrow/shared';
import { Badge, Banner, Button, Card, DayInput, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, Input, OptionSelect, StatusChip, Switch, Textarea, Unsaved, useFormErrors } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Check, OctagonAlert, Send, X } from 'lucide-react';
import * as React from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api/client';
import { useAction } from '../api/hooks';
import { Loaded, PageHeader } from '../components/common';
import { useCompany } from '../session';
import { NEWS_ICONS } from './shared';

export function NewsPage() {
  const { companyId, siteId, can, timeZone } = useCompany();
  const [params, setParams] = useSearchParams();
  const news = useQuery({ queryKey: ['news', companyId, siteId, ''], queryFn: () => api<NewsStats[]>('/v1/console/news', { query: { siteId } }) });
  const [readers, setReaders] = React.useState<NewsStats | null>(null);
  const decide = useAction((v: { id: string; yes: boolean }) => api(`/v1/news/${v.id}/${v.yes ? 'approve' : 'reject'}`, { method: 'POST', body: v.yes ? undefined : {} }), { done: (_r, v) => (v.yes ? 'News sent' : 'News turned down'), refresh: ['news'] });
  const write = (on: boolean) => setParams(on ? { new: '' } : {});
  return (
    <>
      <PageHeader title="Site news" note="Sent is not the same as read. Press the count to see who still needs to know."><Button onClick={() => write(true)}><Send aria-hidden className="size-icon-md" />Send news</Button></PageHeader>
      <Loaded query={news} empty={{ when: (d) => !d.length, title: 'No news yet', text: 'Tell everybody about lifts, pours, closed roads and weather in one go.', action: <Button onClick={() => write(true)}>Send news</Button> }}>
        {(all) => (
          <Card className="overflow-hidden"><ul className="divide-y divide-border">
            {all.map((n) => {
              const Icon = NEWS_ICONS[n.kind];
              const share = n.sentTo ? (n.read / n.sentTo) * 100 : 0;
              return (
                <li key={n.id} className="grid gap-x-8 gap-y-4 p-3.5 md:grid-cols-[minmax(0,1fr)_13rem]">
                  <div className="flex flex-col gap-1.5">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg-secondary"><Icon aria-hidden className="size-icon-sm" />{NEWS_KIND_LABELS[n.kind]}{n.urgent ? <Badge tone="urgent"><OctagonAlert aria-hidden className="size-icon-sm" />Urgent</Badge> : null}{n.siteId ? (siteId ? null : <Badge>{n.siteName}</Badge>) : <Badge>All sites</Badge>}{n.includeSubcontractors ? null : <Badge tone="info">Crew only</Badge>}</p>
                    <h2 className="text-lg leading-tight">{n.title}</h2>
                    {n.happensAt ? <p className="flex items-center gap-2 font-medium"><CalendarClock aria-hidden className="size-icon-sm" />{whenLabel(n.happensAt, timeZone)}</p> : null}
                    <p className="max-w-prose whitespace-pre-wrap">{n.body}</p>
                    <p className="text-sm text-fg-muted">{n.createdByName}, {timeAgo(n.sentAt ?? n.createdAt)}</p>
                  </div>
                  {n.status === 'sent' ? (
                    <button type="button" onClick={() => setReaders(n)} className="self-start rounded-md text-left" aria-label={`${n.read} of ${n.sentTo} have read ${n.title}. See who.`}>
                      <span className="block text-xl leading-none font-semibold tabular-nums">{n.read} of {n.sentTo}</span>
                      <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-pill bg-surface-inset-hover"><span className="block h-full rounded-pill bg-brand" style={{ width: `${share}%` }} /></span>
                      <span className="mt-1.5 block text-sm font-medium text-link">{n.read === n.sentTo ? 'Everybody has read it' : `${n.sentTo - n.read} still to read it`}</span>
                    </button>
                  ) : n.status === 'pending_approval' && can('manager') ? (
                    <div className="flex flex-col gap-2 self-start"><StatusChip status={n.status} /><Button loading={decide.isPending} onClick={() => decide.mutate({ id: n.id, yes: true })}><Check aria-hidden className="size-icon-md" />Approve and send</Button><Button variant="secondary" onClick={() => decide.mutate({ id: n.id, yes: false })}><X aria-hidden className="size-icon-md" />Turn down</Button></div>
                  ) : <div><StatusChip status={n.status} /></div>}
                </li>
              );
            })}
          </ul></Card>
        )}
      </Loaded>
      {params.has('new') ? <Compose onClose={() => write(false)} /> : null}
      {readers ? <ReadersDialog news={readers} onClose={() => setReaders(null)} /> : null}
    </>
  );
}

export function ReadersDialog({ news, onClose }: { news: NewsStats; onClose: () => void }) {
  const { timeZone } = useCompany();
  const q = useQuery({ queryKey: ['readers', news.id], queryFn: () => api<{ userId: string; name: string; employer: string | null; role: Role; readAt: string | null }[]>(`/v1/console/news/${news.id}/readers`) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-2xl">
      <DialogHeader><DialogTitle>{news.title}</DialogTitle><DialogDescription>Who has read it</DialogDescription></DialogHeader>
      <Loaded query={q}>
        {(people) => {
          const list = (read: boolean) => people.filter((p) => !!p.readAt === read);
          const col = (read: boolean, title: string) => (
            <section><h3 className="mb-1 text-lg font-semibold">{title} ({list(read).length})</h3><ul>{list(read).map((p) => <li key={p.userId} className="border-b border-border py-2 last:border-0"><span className="block font-medium">{p.name}</span><span className="block text-sm text-fg-secondary">{read ? whenLabel(p.readAt!, timeZone) : p.employer}</span></li>)}</ul></section>
          );
          return <div className="grid gap-6 sm:grid-cols-2">{list(false).length ? col(false, 'Not yet') : <Banner tone="success" title="Everybody has read it" className="self-start" />}{col(true, 'Read')}</div>;
        }}
      </Loaded>
    </DialogContent></Dialog>
  );
}

export function Compose({ onClose }: { onClose: () => void }) {
  const { companyId, siteId, sites, can, today, timeZone } = useCompany();
  const templates = useQuery({ queryKey: ['templates', companyId], queryFn: () => api<NewsTemplate[]>('/v1/news-templates') });
  const policy = useQuery({ queryKey: ['news-policy', companyId], queryFn: () => api<{ newsApproval: string }>('/v1/console/news-policy') });
  const waits = policy.data?.newsApproval === 'requires_approval';
  const [f, setF] = React.useState({ template: '', site: siteId ?? (can('manager') ? '' : (sites[0]?.id ?? '')), kind: 'general' as NewsKind, title: '', body: '', urgent: false, day: today, time: '', subs: true });
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const { form, showError } = useFormErrors();
  const [tried, setTried] = React.useState(false);
  // News keeps one moment, not a day by itself. Without a time the chosen day would be lost.
  const needsTime = f.day !== today && !f.time;
  const send = useAction(() => api('/v1/news', { method: 'POST', body: { siteId: f.site || null, kind: f.kind, urgent: f.urgent, title: f.title, body: f.body, happensAt: f.time ? onSite(f.day, f.time, timeZone).toISOString() : null, includeSubcontractors: f.subs } }), { done: waits ? 'Waiting for approval' : 'News sent', refresh: ['news'], then: onClose });
  // A template that nobody changed is not lost work.
  const from = templates.data?.find((t) => t.id === f.template);
  const written = f.title !== (from?.title ?? '') || f.body !== (from?.body ?? '');
  const pick = (id: string) => { const t = templates.data?.find((x) => x.id === id); setF((x) => ({ ...x, template: id, ...(t ? { kind: t.kind, title: t.title, body: t.body, urgent: t.urgent } : {}) })); };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-xl">
      <Unsaved when={written} />
      <form ref={form} noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (f.title.trim() && f.body.trim() && !needsTime) send.mutate(); else showError(); }}>
        <DialogHeader className="mb-0"><DialogTitle>Send news</DialogTitle><DialogDescription>It reaches phones at once. Each person presses a button when they have read it.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Site"><OptionSelect value={f.site} allLabel="All sites" onValueChange={set('site')} options={sites.filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <Field label="Start from"><OptionSelect value={f.template} allLabel="Empty page" onValueChange={pick} options={(templates.data ?? []).map((t) => ({ value: t.id, label: t.name }))} /></Field>
        </div>
        <Field label="About"><OptionSelect value={f.kind} onValueChange={(v) => set('kind')(v as NewsKind)} options={Object.entries(NEWS_KIND_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Headline" required error={tried && !f.title.trim() ? 'Write a headline.' : undefined}><Input maxLength={120} value={f.title} onChange={(e) => set('title')(e.target.value)} /></Field>
        <Field label="What do people need to know?" required error={tried && !f.body.trim() ? 'Write a few words.' : undefined}><Textarea rows={4} maxLength={2000} value={f.body} onChange={(e) => set('body')(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Day"><DayInput value={f.day} onValueChange={set('day')} /></Field><Field label="Time, if it has one" hint="Puts it on the day sheet." error={tried && needsTime ? 'Add a time, or people will not see the day. For a whole day, use the time it starts.' : undefined}><Input type="time" value={f.time} onChange={(e) => set('time')(e.target.value)} /></Field></div>
        <div><Switch label="Urgent" hint="Stands out, ignores topic choices, and goes by email too." checked={f.urgent} onCheckedChange={set('urgent')} /><Switch label="Include subcontractors" checked={f.subs} onCheckedChange={set('subs')} /></div>
        <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" variant={f.urgent && !waits ? 'danger' : 'primary'} loading={send.isPending}>{waits ? 'Send for approval' : f.urgent ? 'Send urgent news' : 'Send news'}</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>
  );
}
