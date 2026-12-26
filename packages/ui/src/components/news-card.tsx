import { CalendarClock, Check, OctagonAlert } from 'lucide-react';
import * as React from 'react';
import { cn } from '../lib/cn';
import { Button } from './button';
import { Badge } from './data';

export interface NewsCardProps {
  kind: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  title: string;
  body: string;
  urgent?: boolean;
  /** When the thing happens, for example "Today, 10:30 am". */
  when?: string;
  /** "Dev Parmar, 20 min ago" */
  from: string;
  /** Set once read: the button becomes a confirmation. */
  readLabel?: string;
  onRead?: () => void;
  saving?: boolean;
  className?: string;
}

/** One piece of site news, for a list with lines between the items. Unread and urgent say so in words. */
export function NewsCard({ kind, icon: Icon, title, body, urgent, when, from, readLabel, onRead, saving, className }: NewsCardProps) {
  const unread = !readLabel;
  return (
    <article className={cn('flex flex-col gap-1.5 py-4', className)}>
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg-secondary">
        <Icon aria-hidden className="size-icon-md" />{kind}
        <span className="ml-auto flex gap-1.5">{urgent ? <Badge tone="urgent"><OctagonAlert aria-hidden className="size-icon-sm" />Urgent</Badge> : null}{unread ? <Badge tone="marker">New</Badge> : null}</span>
      </p>
      <h3 className="text-lg leading-snug">{title}</h3>
      {when ? <p className="flex items-center gap-2 font-medium"><CalendarClock aria-hidden className="size-icon-md shrink-0" />{when}</p> : null}
      <p className="whitespace-pre-wrap">{body}</p>
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-fg-muted">{from}{readLabel ? <span className="flex items-center gap-1 font-medium text-success-tint-fg"><Check aria-hidden className="size-icon-sm" />{readLabel}</span> : null}</p>
      {!readLabel && onRead ? <Button size="tap" block variant={urgent ? 'primary' : 'tint'} className="mt-2" loading={saving} loadingLabel="Saving" onClick={onRead}><Check aria-hidden className="size-icon-md" />I&apos;ve read this</Button> : null}
    </article>
  );
}
