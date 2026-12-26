import { ISSUE_KIND_LABELS, NEWS_KIND_LABELS, allWords, clock, dayOf, timeAgo, type Issue, type NewsStats, type Note } from '@barrow/shared';
import { Avatar, Badge, Button, Card, FileList, PriorityBadge } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, OctagonAlert, Send, UserRound } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { api, photoUrl } from '../api/client';
import { Loaded, Photos } from '../components/common';
import { Voice } from '../components/Voice';
import { useCompany } from '../session';
import { ReadersDialog } from './NewsPage';
import { ISSUE_ICONS, NEWS_ICONS } from './shared';

const H2 = ({ children, to }: { children: React.ReactNode; to: string }) => <h2 className="flex items-baseline justify-between gap-3 text-lg leading-tight">{children}<Link to={to} className="text-sm font-medium text-link">See all</Link></h2>;

/** The day sheet: what is on, what is open, what people wrote. What a site manager wants to know at 6:45. */
export function TodayPage() {
  const { companyId, siteId, today, timeZone } = useCompany();
  const news = useQuery({ queryKey: ['news', companyId, siteId, ''], queryFn: () => api<NewsStats[]>('/v1/console/news', { query: { siteId } }) });
  const issues = useQuery({ queryKey: ['issues', companyId, siteId, 'today'], queryFn: () => api<{ total: number; items: Issue[] }>('/v1/issues', { query: { siteId, openOnly: true, sort: 'priority', limit: 7 } }) });
  const notes = useQuery({ queryKey: ['notes', companyId, siteId, 'today'], queryFn: () => api<{ items: Note[] }>('/v1/notes', { query: { siteId, limit: 8 } }) });
  const [readers, setReaders] = React.useState<NewsStats | null>(null);
  const date = new Intl.DateTimeFormat('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(new Date());
  return (
    <>
      <div className="mb-4.5 flex flex-wrap items-center justify-between gap-4"><h1 className="text-2xl leading-tight">{date}</h1><Button asChild><Link to="/news?new"><Send aria-hidden className="size-icon-md" />Send news</Link></Button></div>
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-7">
          <section className="flex flex-col gap-3">
            <H2 to="/news">On today</H2>
            <Loaded query={news} rows={2}>
              {(all) => {
                const on = all.filter((n) => n.status === 'sent' && n.happensAt && dayOf(n.happensAt, timeZone) === today).sort((a, b) => a.happensAt!.localeCompare(b.happensAt!));
                if (!on.length) return <p className="rounded-lg bg-surface-inset px-3.5 py-4 text-fg-secondary">Nothing planned. News with a time for today shows up here.</p>;
                return (
                  <Card className="divide-y divide-border">
                    {on.map((n) => {
                      const Icon = NEWS_ICONS[n.kind];
                      const over = Date.parse(n.happensAt!) < Date.now();
                      return (
                        <article key={n.id} className="grid gap-x-6 gap-y-1 p-3.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_6rem]">
                          <p className={`text-lg leading-tight font-semibold whitespace-nowrap tabular-nums ${over ? 'text-fg-muted' : ''}`}><time dateTime={n.happensAt!}>{clock(n.happensAt!, timeZone)}</time></p>
                          <div><p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg-secondary"><Icon aria-hidden className="size-icon-sm" />{NEWS_KIND_LABELS[n.kind]}{n.urgent ? <Badge tone="urgent"><OctagonAlert aria-hidden className="size-icon-sm" />Urgent</Badge> : null}</p><h3 className="mt-0.5 text-md leading-snug">{n.title}</h3><p className="mt-1 text-sm text-fg-secondary">{n.body}</p></div>
                          <button type="button" onClick={() => setReaders(n)} className="self-start rounded-sm text-left"><span className="block font-medium tabular-nums">{n.read} of {n.sentTo}</span><span aria-hidden className="my-1.5 block h-1 overflow-hidden rounded-pill bg-surface-inset-hover"><span className="block h-full rounded-pill bg-brand" style={{ width: `${n.sentTo ? (n.read / n.sentTo) * 100 : 0}%`}} /></span><span className="text-sm font-medium text-link">read it</span></button>
                        </article>
                      );
                    })}
                  </Card>
                );
              }}
            </Loaded>
          </section>
          <section className="flex flex-col gap-3">
            <H2 to="/notes">Latest notes</H2>
            <Loaded query={notes} empty={{ when: (d) => !d.items.length, title: 'No notes yet', text: 'People add notes from the phone app.' }}>
              {(d) => <Card className="divide-y divide-border">{d.items.map((n) => (
                <article key={n.id} className="grid gap-4 p-3.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="flex min-w-0 flex-col gap-2">
                    <p className="flex items-center gap-2.5 text-sm text-fg-muted"><Avatar name={n.authorName} size="xs" aria-hidden /><span><span className="font-medium text-fg">{n.authorName}</span>{n.areaName ? `, ${n.areaName}`: ''}{siteId ? '' : `, ${n.siteName}`}. {timeAgo(n.createdAt)}</span></p>
                    {n.text ? <p dir="auto" className="line-clamp-5">{n.text}</p> : null}{n.recording ? <Voice recording={n.recording} by={n.authorName} /> : null}
                    <FileList files={n.files} about={n.text || `Note by ${n.authorName}`} link={photoUrl} className="max-w-sm" />
                  </div>
                  {n.photos.length ? <div className="w-40"><Photos photos={n.photos} about={n.text || `Note by ${n.authorName}`} /></div> : null}
                </article>
              ))}</Card>}
            </Loaded>
          </section>
        </div>
        <section className="flex flex-col gap-3">
          <H2 to="/issues">Still open</H2>
          <Loaded query={issues} empty={{ when: (d) => !d.total, title: 'Nothing is open', text: 'New issues show up here at once.' }}>
            {(d) => (
              <Card className="divide-y divide-border">
                {d.items.map((i) => {
                  const Icon = ISSUE_ICONS[i.kind];
                  return (
                    <Link key={i.id} to={`/issues/${i.id}`} className="flex flex-col gap-1 px-3.5 py-4 transition-colors duration-fast ease-standard hover:bg-surface-page">
                      <span className="flex flex-wrap items-center gap-2"><span className="flex items-center gap-2 font-medium"><Icon aria-hidden className="size-icon-sm" />{ISSUE_KIND_LABELS[i.kind]}</span><PriorityBadge priority={i.priority} className="ml-auto" /></span>
                      <span dir="auto" className="line-clamp-2 text-sm">{allWords(i.text, i.recordings[0]) || 'Voice recording'}</span>
                      <span className="flex items-center gap-1.5 text-sm text-fg-secondary"><UserRound aria-hidden className="size-icon-sm" />{i.ownerName ?? <strong className="text-danger-tint-fg">Nobody has it yet</strong>}<span className="text-fg-muted">{timeAgo(i.createdAt)}</span></span>
                    </Link>
                  );
                })}
                {d.total > d.items.length ? <Link to="/issues" className="flex items-center gap-2 p-4 font-medium text-link">{d.total - d.items.length} more<ArrowRight aria-hidden className="size-icon-sm" /></Link> : null}
              </Card>
            )}
          </Loaded>
        </section>
      </div>
      {readers ? <ReadersDialog news={readers} onClose={() => setReaders(null)} /> : null}
    </>
  );
}
