import { ISSUE_KIND_LABELS, allWords, timeAgo, type Issue } from '@barrow/shared';
import { Button, EmptyState, PriorityBadge, StatusChip, ToggleGroup, ToggleGroupItem } from '@barrow/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { CircleCheck, Plus, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Loaded, Title } from '../components/bits';
import { QueuePanel } from '../components/QueuePanel';
import { api } from '../lib/api';
import { ISSUE_ICONS } from '../lib/labels';
import { useOnline } from '../lib/online';
import { useSite } from '../lib/session';
import { useQueueCtx } from '../lib/useQueue';

const VIEWS = { open: 'Open', mine: 'Mine to fix', closed: 'Done' } as const;
type View = keyof typeof VIEWS;
const PAGE = 50;

export function IssueRow({ i }: { i: Issue }) {
  const Icon = ISSUE_ICONS[i.kind];
  return (
    <Link to={`/issues/${i.id}`} className="flex gap-3 rounded-md py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="flex items-start gap-2 font-medium"><Icon aria-hidden className="mt-0.5 size-icon-md shrink-0" /><span>{ISSUE_KIND_LABELS[i.kind]}{i.areaName ? <span className="font-regular text-fg-secondary"> {i.areaName}</span> : null}</span></p>
          <p dir="auto" className="line-clamp-2">{allWords(i.text, i.recordings.find((r) => r.stage === 'before')) || 'Voice recording'}</p>
          <p className="flex flex-wrap items-center gap-1.5">{i.status === 'closed' ? null : <PriorityBadge priority={i.priority} />}{i.status === 'open' ? null : <StatusChip status={i.status} />}</p>
          <p className="flex items-center gap-1.5 text-sm text-fg-secondary"><UserRound aria-hidden className="size-icon-sm shrink-0" /><span className="truncate">{i.ownerName ?? 'Nobody yet'}</span><span className="ml-auto shrink-0 text-fg-muted">{timeAgo(i.closedAt ?? i.createdAt)}</span></p>
        </div>
        {i.photos[0] ? <img src={i.photos.at(-1)!.url} alt="" loading="lazy" className="size-14 shrink-0 rounded-md object-cover" /> : null}
    </Link>
  );
}

export function Issues() {
  const { site, can } = useSite();
  const online = useOnline();
  const queue = useQueueCtx();
  const [view, setView] = useState<View>('open');
  const issues = useInfiniteQuery({
    queryKey: ['issues', site.id, view], initialPageParam: 0, enabled: online,
    queryFn: ({ pageParam }) => api.issues({ siteId: site.id, limit: PAGE, offset: pageParam, ...(view === 'closed' ? { status: 'closed' } : { openOnly: true, sort: 'priority', owner: view === 'mine' ? 'me' : undefined }) }),
    getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length * PAGE : undefined),
  });
  return (
    <div className="flex flex-col gap-4">
      <Title action={<Button asChild size="tap"><Link to="/issues/new"><Plus aria-hidden className="size-icon-md" />Report</Link></Button>}>Issues</Title>
      <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as View)} aria-label="Show" track>{Object.entries(VIEWS).map(([k, l]) => <ToggleGroupItem key={k} value={k} variant="view">{l}</ToggleGroupItem>)}</ToggleGroup>
      <QueuePanel items={queue.items.filter((q) => q.kind === 'issue')} online={online} onChange={queue.reload} onSendNow={() => void queue.flush()} />
      <Loaded query={issues}>
        {(d) => {
          const items = d.pages.flatMap((p) => p.items);
          const total = d.pages.at(-1)!.total;
          if (!items.length) return <EmptyState icon={CircleCheck} title={view === 'mine' ? 'Nothing for you to fix' : view === 'closed' ? 'Nothing done yet' : 'No open issues'} description={can('issue.seeAll') ? undefined : 'You see issues that you reported or that are yours to fix.'} />;
          return (
            <>
              <ul className="flex flex-col divide-y divide-border">{items.map((i) => <li key={i.id}><IssueRow i={i} /></li>)}</ul>
              {total > PAGE ? <p role="status" className="text-center text-sm text-fg-secondary">{issues.isFetchNextPageError ? 'More issues did not load. Try again.' : issues.hasNextPage ? `${items.length} of ${total} issues` : `All ${total} issues`}</p> : null}
              {issues.hasNextPage ? <Button variant="secondary" size="tap" loading={issues.isFetchingNextPage} onClick={() => void issues.fetchNextPage()}>Show more issues</Button> : null}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}
