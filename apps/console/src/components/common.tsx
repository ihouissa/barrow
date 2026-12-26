import { Banner, Button, Dialog, DialogContent, DialogDescription, DialogTitle, EmptyState, OptionSelect, Skeleton, type SelectOption } from '@barrow/ui';
import type { Photo } from '@barrow/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { Inbox } from 'lucide-react';
import * as React from 'react';
import { messageOf, photoUrl } from '../api/client';

export function PageHeader({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-4.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div><h1 className="text-2xl leading-tight font-semibold">{title}</h1>{note ? <p className="mt-1 max-w-2xl text-fg-secondary">{note}</p> : null}</div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}
export const ErrorBanner = ({ error, onRetry, title = 'This did not load' }: { error: unknown; onRetry?: () => void; title?: string }) => (
  <Banner tone="danger" title={title} action={onRetry ? <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button> : undefined}>{messageOf(error)}</Banner>
);
export const LoadingRows = ({ rows = 4 }: { rows?: number }) => <div role="status" aria-label="Loading" className="flex flex-col gap-3">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>;

/** Waiting, broken, empty, or the data. */
export function Loaded<T>({ query, empty, rows, children }: { query: UseQueryResult<T>; empty?: { when: (d: T) => boolean; title: string; text?: string; action?: React.ReactNode }; rows?: number; children: (d: T) => React.ReactNode }) {
  if (query.isPending) return <LoadingRows rows={rows} />;
  if (query.isError) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  if (empty?.when(query.data)) return <EmptyState icon={Inbox} title={empty.title} description={empty.text} action={empty.action} />;
  return <>{children(query.data)}</>;
}
export function Filter({ label, ...props }: { label: string; value: string; onValueChange: (v: string) => void; options: SelectOption[]; allLabel?: string }) {
  return <div className="w-full min-w-40 flex-1 sm:max-w-56"><OptionSelect aria-label={label} {...props} /></div>;
}

export function Photos({ photos, about, size = 'grid' }: { photos: Photo[]; about: string; size?: 'grid' | 'wide' }) {
  const [open, setOpen] = React.useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className={photos.length === 1 ? '' : `grid gap-1.5 ${size === 'wide' ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {photos.map((p, i) => <button key={p.id} type="button" aria-label={`Open photo ${i + 1}: ${about}`} onClick={() => setOpen(i)} className="block w-full overflow-hidden rounded-md bg-surface-inset"><img src={photoUrl(p.url)} alt="" loading="lazy" className={`w-full object-cover ${photos.length === 1 ? 'aspect-[4/3]' : 'aspect-square'}`} /></button>)}
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-4xl"><DialogTitle className="mb-3 pr-10">Photo {(open ?? 0) + 1} of {photos.length}</DialogTitle><DialogDescription className="sr-only">{about}</DialogDescription>
          {open !== null && photos[open] ? <img src={photoUrl(photos[open].url)} alt={about} className="max-h-[75dvh] w-full rounded-md object-contain" /> : null}</DialogContent>
      </Dialog>
    </>
  );
}
