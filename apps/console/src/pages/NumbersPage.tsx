import { ISSUE_KIND_LABELS, type IssueKind } from '@barrow/shared';
import { BarChart, Card, OptionSelect } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { api } from '../api/client';
import { Loaded, PageHeader } from '../components/common';
import { useCompany } from '../session';

interface Numbers { weeks: { weekStart: string; notes: number; issuesOpened: number; issuesClosed: number }[]; openByKind: { kind: IssueKind; open: number }[]; hoursToFirstAction: number | null; daysToClose: number | null; newsReadShare: number | null }

/** Sentences first, because they answer the question. Charts below for the trend. */
export function NumbersPage() {
  const { companyId, siteId, timeZone } = useCompany();
  const [weeks, setWeeks] = React.useState('8');
  const q = useQuery({ queryKey: ['numbers', companyId, siteId, weeks], queryFn: () => api<Numbers>('/v1/console/numbers', { query: { siteId, weeks } }) });
  const label = (iso: string) => new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', timeZone }).format(new Date(iso));
  const time = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} minutes` : h < 48 ? `${Math.round(h)} hours` : `${Math.round(h / 24)} days`);
  return (
    <>
      <PageHeader title="Numbers" note="Weeks start on Monday."><div className="w-48"><OptionSelect aria-label="How far back" value={weeks} onValueChange={setWeeks} options={['4', '8', '12'].map((w) => ({ value: w, label: `Last ${w} weeks` }))} /></div></PageHeader>
      <Loaded query={q}>
        {(n) => {
          const chart = (title: string, unit: string, k: 'notes' | 'issuesOpened' | 'issuesClosed') => <Card className="p-3.5"><BarChart title={title} unit={unit} data={n.weeks.map((w) => ({ label: label(w.weekStart), value: w[k] }))} /></Card>;
          return (
            <div className="flex flex-col gap-6">
              <div className="grid gap-x-10 gap-y-3 text-lg md:grid-cols-3">
                <p className="border-t border-border pt-4">{n.hoursToFirstAction === null ? 'No issue has been picked up yet.' : <>Half of the issues are picked up within <strong>{time(n.hoursToFirstAction)}</strong>.</>}</p>
                <p className="border-t border-border pt-4">{n.daysToClose === null ? 'No issue has been closed yet.' : <>Half of the closed issues were done within <strong>{time(n.daysToClose * 24)}</strong>.</>}</p>
                <p className="border-t border-border pt-4">{n.newsReadShare === null ? 'No news was sent.' : <><strong>{Math.round(n.newsReadShare * 100)}%</strong> of site news was read by the people who got it.</>}</p>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {chart('Notes per week', 'notes', 'notes')}
                <Card className="p-3.5"><h2 className="mb-3 text-md font-medium">Open now, by kind</h2>{n.openByKind.length ? <ul className="flex flex-col gap-3">{n.openByKind.map((k) => <li key={k.kind} className="grid grid-cols-[9rem_minmax(0,1fr)_2rem] items-center gap-3"><span>{ISSUE_KIND_LABELS[k.kind]}</span><span aria-hidden className="h-2.5 rounded-pill bg-brand" style={{ width: `${(k.open / n.openByKind[0]!.open) * 100}%` }} /><strong className="text-right tabular-nums">{k.open}</strong></li>)}</ul> : <p className="text-fg-secondary">Nothing is open.</p>}</Card>
                {chart('New issues per week', 'issues', 'issuesOpened')}{chart('Issues done per week', 'issues', 'issuesClosed')}
              </div>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
