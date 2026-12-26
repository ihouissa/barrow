import { NEWS_KIND_LABELS, can, timeAgo, whenLabel, type NewsStats } from '@barrow/shared';
import { Banner, Button, EmptyState, NewsCard, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, StatusChip, ToggleGroup, ToggleGroupItem } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { Bell, Check, Megaphone, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Loaded, Title } from '../components/bits';
import { api } from '../lib/api';
import { NEWS_ICONS } from '../lib/labels';
import { useOnline } from '../lib/online';
import { pushState, type PushState } from '../lib/push';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useSave } from '../lib/useSave';

export function News() {
  const { role } = useSite();
  const sender = !!role && can(role, 'news.send');
  const [tab, setTab] = useState<'inbox' | 'readers'>('inbox');
  return (
    <div className="flex flex-col gap-4">
      <Title action={sender ? <Button asChild size="tap"><Link to="/news/new"><Send aria-hidden className="size-icon-md" />Send</Link></Button> : undefined}>Site news</Title>
      {sender ? <ToggleGroup type="single" value={tab} onValueChange={(v) => v && setTab(v as typeof tab)} aria-label="Show" track><ToggleGroupItem value="inbox" variant="view">News</ToggleGroupItem><ToggleGroupItem value="readers" variant="view">Who read it</ToggleGroupItem></ToggleGroup> : null}
      {tab === 'inbox' ? <Inbox /> : <Sent />}
    </div>
  );
}

function Inbox() {
  const { site } = useSite();
  const { timeZone } = useCompany();
  const online = useOnline();
  const news = useQuery({ queryKey: ['news', site.id], queryFn: () => api.news(site.id), enabled: online });
  const read = useSave((id: string) => api.readNews(id), { refresh: ['news', 'news-stats'] });
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => void pushState().then(setPush), []);
  return (
    <>
      {push === 'default' || push === 'off' ? <Link to="/me" className="flex min-h-tap items-center gap-3 rounded-md bg-surface-inset px-4 py-2 text-sm font-medium"><Bell aria-hidden className="size-icon-md shrink-0" />Get news when the app is closed<span className="ml-auto shrink-0 text-link">Turn on</span></Link> : null}
      <Loaded query={news}>
        {(all) => {
          if (!all.length) return <EmptyState icon={Megaphone} title="No news yet" description="Crane lifts, pours, closed roads and weather show up here." />;
          const items = [...all].sort((a, b) => Number(!!a.readAt) - Number(!!b.readAt) || (a.readAt ? 0 : Number(b.urgent) - Number(a.urgent)));
          return <ul className="-mt-3 flex flex-col divide-y divide-border">{items.map((n) => (
            <li key={n.id}><NewsCard kind={NEWS_KIND_LABELS[n.kind]} icon={NEWS_ICONS[n.kind]} title={n.title} body={n.body} urgent={n.urgent} when={n.happensAt ? whenLabel(n.happensAt, timeZone) : undefined}
              from={`${n.createdByName ?? 'Site office'}, ${timeAgo(n.sentAt ?? n.createdAt)}${n.siteId ? '' : '. All sites'}`} readLabel={n.readAt ? 'You read this' : undefined} onRead={() => read.mutate(n.id)} saving={read.isPending && read.variables === n.id} /></li>
          ))}</ul>;
        }}
      </Loaded>
    </>
  );
}

function Sent() {
  const { site } = useSite();
  const stats = useQuery({ queryKey: ['news-stats', site.id], queryFn: () => api.newsStats(site.id) });
  const [open, setOpen] = useState<NewsStats | null>(null);
  return (
    <Loaded query={stats}>
      {(all) => (
        <>
          <ul className="flex flex-col divide-y divide-border">{all.map((n) => (
            <li key={n.id}><button type="button" disabled={n.status !== 'sent'} onClick={() => setOpen(n)} className="flex min-h-tap w-full items-center gap-3 rounded-md py-3 text-left">
                <span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{n.title}</span><span className="block text-sm text-fg-muted">{timeAgo(n.sentAt ?? n.createdAt)}</span></span>
                {n.status === 'sent' ? <span className="shrink-0 text-right"><span className="block text-xl leading-none font-semibold tabular-nums">{n.read} of {n.sentTo}</span><span className="block text-sm text-fg-secondary">read it</span></span> : <StatusChip status={n.status} />}
            </button></li>
          ))}</ul>
          <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}><SheetContent side="bottom" className="mx-auto max-w-md px-4">{open ? <Readers n={open} /> : null}</SheetContent></Sheet>
        </>
      )}
    </Loaded>
  );
}

function Readers({ n }: { n: NewsStats }) {
  const { timeZone } = useCompany();
  const q = useQuery({ queryKey: ['readers', n.id], queryFn: () => api.readers(n.id) });
  return (
    <>
      <SheetHeader><SheetTitle>{n.title}</SheetTitle><SheetDescription>Who has read it</SheetDescription></SheetHeader>
      <Loaded query={q}>
        {(people) => {
          const not = people.filter((p) => !p.readAt);
          return (
            <div className="flex flex-col gap-4">
              {not.length ? <section><h3 className="mb-1 text-lg font-semibold">Not yet ({not.length})</h3><ul>{not.map((p) => <li key={p.userId} className="border-b border-border py-2.5 last:border-0"><span className="block font-medium">{p.name}</span><span className="block text-sm text-fg-secondary">{p.employer}</span></li>)}</ul></section> : <Banner tone="success" title="Everybody has read it" />}
              <section><h3 className="mb-1 text-lg font-semibold">Read ({people.length - not.length})</h3><ul>{people.filter((p) => p.readAt).map((p) => <li key={p.userId} className="flex items-center gap-2 border-b border-border py-2.5 last:border-0"><Check aria-hidden className="size-icon-md text-success-tint-fg" /><span className="flex-1 font-medium">{p.name}</span><span className="text-sm text-fg-muted">{whenLabel(p.readAt!, timeZone)}</span></li>)}</ul></section>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
