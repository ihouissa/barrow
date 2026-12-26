import type { Site } from '@barrow/shared';
import { Banner, Button, Skeleton, ToggleGroup, ToggleGroupItem } from '@barrow/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import { ArrowLeft, LocateFixed, MapPin, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { getFix } from '../lib/geo';
import { friendlyError } from '../lib/messages';

export const Title = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className={`flex items-center justify-between gap-3 ${action ? 'min-h-tap' : ''}`}><h1 className="text-2xl leading-tight font-semibold">{children}</h1>{action}</div>
);
export const Back = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="-ml-1 inline-flex min-h-tap items-center gap-2 self-start pr-4 font-medium text-link"><ArrowLeft aria-hidden className="size-icon-md" />{children}</Link>
);

/** Waiting, broken, or the data. */
export function Loaded<T>({ query, rows = 3, children }: { query: UseQueryResult<T>; rows?: number; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <Banner tone="danger" title="This did not load"><p>{friendlyError(query.error)}</p><Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>Try again</Button></Banner>;
  if (query.fetchStatus === 'paused' || query.fetchStatus === 'idle') return null; // no signal: the banner on top already says so
  return <div aria-busy className="flex flex-col divide-y divide-border">{Array.from({ length: rows }, (_, i) => <div key={i} className="flex flex-col gap-2.5 py-3"><div className="flex items-center gap-3"><Skeleton className="size-6 rounded-pill" /><Skeleton className="h-4 w-32" /></div><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" /></div>)}</div>;
}

/** Where on the site. One tap; tapping again takes it away. */
export function AreaPicker({ site, value, onChange }: { site: Site; value: string; onChange: (id: string) => void }) {
  if (!site.areas.length) return null;
  return (
    <fieldset>
      <legend className="mb-2 font-medium">Where? <span className="font-regular text-fg-muted">If it matters</span></legend>
      <ToggleGroup type="single" value={value} onValueChange={onChange} aria-label="Area">
        {site.areas.map((a) => <ToggleGroupItem key={a.id} value={a.id} className="h-control-md">{a.name}</ToggleGroupItem>)}
      </ToggleGroup>
    </fieldset>
  );
}

export interface Pin { lat: number; lng: number }
/** Add the phone's position. Off until asked for. */
export function PinButton({ value, onChange }: { value: Pin | null; onChange: (p: Pin | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const find = async () => {
    setBusy(true); setError(null);
    try { const f = await getFix(); onChange({ lat: f.lat, lng: f.lng }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div>
      {value ? (
        <p className="flex min-h-tap items-center gap-2 font-medium"><MapPin aria-hidden className="size-icon-md text-link" />Your position is added<Button variant="ghost" className="ml-auto" onClick={() => onChange(null)}><X aria-hidden className="size-icon-md" />Take off</Button></p>
      ) : (
        <Button variant="ghost" size="tap" className="-ml-3 px-3" loading={busy} onClick={() => void find()}>{busy ? null : <LocateFixed aria-hidden className="size-icon-md" />}Add my position</Button>
      )}
      {error ? <p role="alert" className="text-sm text-danger-tint-fg">{error}</p> : null}
    </div>
  );
}
export const PinLink = ({ lat, lng }: { lat: number | null; lng: number | null }) => lat === null || lng === null ? null : (
  <a href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=19/${lat}/${lng}`} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center gap-2 font-medium text-link"><MapPin aria-hidden className="size-icon-md" />See the position on a map</a>
);
