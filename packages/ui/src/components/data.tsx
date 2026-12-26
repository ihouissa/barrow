import * as AvatarPrimitive from '@radix-ui/react-avatar';
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cva, type VariantProps } from 'class-variance-authority';
import {
  Ban, CircleAlert, CircleCheck, CircleDot, CircleX, Clock, Hammer, Info, Minus, OctagonAlert, Phone, Send, TriangleAlert, X,
} from 'lucide-react';
import * as React from 'react';
import { ISSUE_STATUSES, MEMBERSHIP_STATUSES, NEWS_STATUSES, PRIORITY_LABELS, type IssueStatus, type MembershipStatus, type NewsStatus, type Priority } from '@barrow/shared';
import { cn } from '../lib/cn';
import { Button, IconButton } from './button';

type IconType = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

/* ---------- Badge ---------- */
export const badgeVariants = cva('inline-flex h-badge shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-xs font-medium [&_svg]:size-3.5', {
  variants: {
    tone: {
      neutral: 'bg-surface-inset text-fg-secondary',
      brand: 'bg-brand text-brand-foreground',
      marker: 'bg-marker text-marker-foreground',
      info: 'bg-info-tint text-info-tint-fg',
      success: 'bg-success-tint text-success-tint-fg',
      warning: 'bg-warning-tint text-warning-tint-fg',
      danger: 'bg-danger-tint text-danger-tint-fg',
      urgent: 'bg-danger text-danger-fg',
    },
  },
  defaultVariants: { tone: 'neutral' },
});
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}
export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

type Tone = NonNullable<VariantProps<typeof badgeVariants>['tone']>;

/* ---------- PriorityBadge: icon and words, never colour alone ---------- */
const priorityMeta: Record<Priority, { icon: IconType; tone: Tone }> = {
  urgent: { icon: OctagonAlert, tone: 'urgent' },
  high: { icon: TriangleAlert, tone: 'warning' },
  normal: { icon: CircleDot, tone: 'neutral' },
  low: { icon: Minus, tone: 'neutral' },
};
export function PriorityBadge({ priority, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { priority: Priority }) {
  const m = priorityMeta[priority];
  const Icon = m.icon;
  // Only "Stop work" is loud and only "Today" has a colour. The others are grey, so a list reads at a glance.
  return (
    <span data-priority={priority} className={cn(badgeVariants({ tone: m.tone }), className)} {...props}>
      <Icon aria-hidden className="size-icon-sm" />
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

/* ---------- StatusChip ---------- */
export const ALL_STATUSES = [...ISSUE_STATUSES, ...NEWS_STATUSES, ...MEMBERSHIP_STATUSES];
export type StatusKey = IssueStatus | NewsStatus | MembershipStatus;
const statusMeta: Record<StatusKey, { label: string; tone: Tone; icon: IconType }> = {
  open: { label: 'Open', tone: 'neutral', icon: CircleDot },
  in_progress: { label: 'Being fixed', tone: 'info', icon: Hammer },
  closed: { label: 'Done', tone: 'success', icon: CircleCheck },
  pending_approval: { label: 'Waiting for approval', tone: 'warning', icon: Clock },
  sent: { label: 'Sent', tone: 'success', icon: Send },
  rejected: { label: 'Turned down', tone: 'danger', icon: CircleX },
  pending: { label: 'Waiting', tone: 'warning', icon: Clock },
  active: { label: 'Has access', tone: 'success', icon: CircleCheck },
  suspended: { label: 'Access stopped', tone: 'danger', icon: Ban },
};
export const STATUS_LABELS = Object.fromEntries(Object.entries(statusMeta).map(([k, v]) => [k, v.label])) as Record<StatusKey, string>;
export function StatusChip({ status, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { status: StatusKey }) {
  const m = statusMeta[status];
  const Icon = m.icon;
  return (
    <span data-status={status} className={cn(badgeVariants({ tone: m.tone }), className)} {...props}>
      <Icon aria-hidden className="size-icon-sm" />
      {m.label}
    </span>
  );
}

/* ---------- Card ---------- */
export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function Card({ className, ...props }, ref) {
  return <div ref={ref} className={cn('rounded-lg border border-border bg-surface-card text-fg', className)} {...props} />;
});
export const CardHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col gap-1 p-4 pb-2', className)} {...props} />
);
export const CardTitle = ({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
  <h3 className={cn('text-xl font-semibold leading-tight', className)} {...props} />
);
export const CardDescription = ({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
  <p className={cn('text-sm text-fg-secondary', className)} {...props} />
);
export const CardContent = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('p-4 pt-2', className)} {...props} />;
export const CardFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex items-center gap-2 border-t border-border p-3.5', className)} {...props} />
);

/* ---------- Avatar ---------- */
const avatarSizes = { xs: 'size-6 text-2xs', sm: 'size-7 text-2xs', md: 'size-8 text-xs', lg: 'size-10 text-sm' } as const;
export interface AvatarProps extends React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root> {
  src?: string;
  /** Name for the image alt text and the initials fallback. */
  name: string;
  size?: keyof typeof avatarSizes;
}
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}
export const Avatar = React.forwardRef<React.ComponentRef<typeof AvatarPrimitive.Root>, AvatarProps>(function Avatar(
  { src, name, size = 'md', className, ...props },
  ref,
) {
  return (
    <AvatarPrimitive.Root ref={ref} className={cn('relative inline-flex shrink-0 overflow-hidden rounded-pill', avatarSizes[size], className)} {...props}>
      {src ? <AvatarPrimitive.Image src={src} alt={name} className="size-full object-cover" /> : null}
      <AvatarPrimitive.Fallback
        role="img"
        aria-label={name}
        delayMs={src ? 300 : 0}
        className="flex size-full items-center justify-center bg-surface-inset font-medium text-fg-secondary"
      >
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
});

/* ---------- Separator / ScrollArea / Skeleton ---------- */
export const Separator = React.forwardRef<
  React.ComponentRef<typeof SeparatorPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root>
>(function Separator({ className, orientation = 'horizontal', decorative = true, ...props }, ref) {
  return (
    <SeparatorPrimitive.Root
      ref={ref}
      decorative={decorative}
      orientation={orientation}
      className={cn('shrink-0 bg-border', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className)}
      {...props}
    />
  );
});

export const ScrollArea = React.forwardRef<
  React.ComponentRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> & { viewportClassName?: string }
>(function ScrollArea({ className, viewportClassName, children, ...props }, ref) {
  return (
    <ScrollAreaPrimitive.Root ref={ref} className={cn('relative overflow-hidden', className)} {...props}>
      <ScrollAreaPrimitive.Viewport className={cn('size-full rounded-[inherit]', viewportClassName)}>{children}</ScrollAreaPrimitive.Viewport>
      <ScrollBar orientation="vertical" />
      <ScrollBar orientation="horizontal" />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
});
function ScrollBar({ orientation }: { orientation: 'vertical' | 'horizontal' }) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      orientation={orientation}
      className={cn('flex touch-none p-0.5 select-none', orientation === 'vertical' ? 'h-full w-2.5' : 'h-2.5 flex-col')}
    >
      <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-pill bg-border-strong" />
    </ScrollAreaPrimitive.Scrollbar>
  );
}

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn('barrow-skeleton rounded-md bg-surface-inset', className)} {...props} />;
}

/* ---------- EmptyState ---------- */
export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  icon?: IconType;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}
export function EmptyState({ icon: Icon, title, description, action, className, ...props }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2.5 px-4 py-8 text-center', className)} {...props}>
      {Icon ? (
        <Icon aria-hidden className="size-6.5 text-fg-secondary" />
      ) : null}
      <h3 className="text-xl leading-tight font-semibold">{title}</h3>
      {description ? <p className="max-w-sm text-fg-secondary">{description}</p> : null}
      {action}
    </div>
  );
}

/* ---------- Banner ---------- */
const bannerVariants = cva('flex items-start gap-2.5 rounded-md px-3.5 py-2.5 text-md', {
  variants: {
    tone: {
      info: 'bg-info-tint text-info-tint-fg',
      success: 'bg-success-tint text-success-tint-fg',
      warning: 'bg-warning-tint text-warning-tint-fg',
      danger: 'bg-danger-tint text-danger-tint-fg',
    },
  },
  defaultVariants: { tone: 'info' },
});
const bannerIcons = { info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleAlert } as const;

export interface BannerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'>, VariantProps<typeof bannerVariants> {
  title?: React.ReactNode;
  action?: React.ReactNode;
  /** Instead of the icon of the tone, when another one says it better. */
  icon?: IconType;
  onDismiss?: () => void;
}
export function Banner({ tone = 'info', title, action, icon, onDismiss, className, children, ...props }: BannerProps) {
  const Icon = icon ?? bannerIcons[tone ?? 'info'];
  return (
    <div role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'} className={cn(bannerVariants({ tone }), className)} {...props}>
      <Icon aria-hidden className="mt-0.5 size-icon-md shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div>{children}</div> : null}
      </div>
      {action}
      {onDismiss ? (
        <IconButton label="Dismiss" size="sm" className="-mt-1 -mr-2" onClick={onDismiss}>
          <X aria-hidden className="size-icon-md" />
        </IconButton>
      ) : null}
    </div>
  );
}

/** One tap to the emergency number. Sits at the top of the issue form. */
export function EmergencyCall({ number, className, ...props }: React.HTMLAttributes<HTMLDivElement> & { number: string }) {
  return (
    <div role="region" aria-label="Emergency" className={cn('flex items-center gap-3 rounded-lg bg-danger-tint p-2 text-danger-tint-fg', className)} {...props}>
      <p className="min-w-0 flex-1 pl-1 text-md leading-snug font-medium">Somebody hurt or in danger?</p>
      <Button asChild variant="danger" size="tap" className="shrink-0">
        <a href={`tel:${number.replace(/\s/g, '')}`}>
          <Phone aria-hidden className="size-icon-md" />
          Call {number}
        </a>
      </Button>
    </div>
  );
}

/* ---------- Tabs ---------- */
export const Tabs = TabsPrimitive.Root;
export const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & { variant?: 'underline' | 'segmented' }
>(function TabsList({ className, variant = 'underline', ...props }, ref) {
  return (
    <TabsPrimitive.List
      ref={ref}
      data-variant={variant}
      className={cn(
        'group inline-flex items-center',
        variant === 'underline' ? 'w-full gap-1 border-b border-border' : 'gap-1 rounded-md bg-surface-inset p-1',
        className,
      )}
      {...props}
    />
  );
});
export const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(function TabsTrigger({ className, ...props }, ref) {
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        'inline-flex h-control-md items-center justify-center gap-2 whitespace-nowrap px-2.5 text-md font-medium text-fg-secondary transition-colors duration-fast ease-standard disabled:opacity-50 hover:text-fg data-[state=active]:text-fg',
        'group-data-[variant=underline]:-mb-px group-data-[variant=underline]:border-b-2 group-data-[variant=underline]:border-transparent group-data-[variant=underline]:data-[state=active]:border-brand',
        'group-data-[variant=segmented]:rounded-sm group-data-[variant=segmented]:data-[state=active]:bg-surface-card group-data-[variant=segmented]:data-[state=active]:shadow-sm',
        className,
      )}
      {...props}
    />
  );
});
export const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(function TabsContent({ className, ...props }, ref) {
  return <TabsPrimitive.Content ref={ref} className={cn('mt-4 outline-none', className)} {...props} />;
});

/* ---------- Table primitives ---------- */
export const Table = React.forwardRef<HTMLTableElement, React.TableHTMLAttributes<HTMLTableElement> & { containerClassName?: string }>(function Table(
  { className, containerClassName, ...props },
  ref,
) {
  return (
    <div className={cn('relative w-full overflow-x-auto rounded-lg border border-border bg-surface-card', containerClassName)}>
      <table ref={ref} className={cn('w-full caption-bottom border-collapse text-md', className)} {...props} />
    </div>
  );
});
export const TableHeader = ({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
  <thead className={cn('border-b border-border', className)} {...props} />
);
export const TableBody = ({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => <tbody className={cn(className)} {...props} />;
export const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(function TableRow({ className, ...props }, ref) {
  return (
    <tr
      ref={ref}
      className={cn('border-b border-border transition-colors duration-fast ease-standard last:border-0 hover:bg-surface-page data-[state=selected]:bg-surface-inset', className)}
      {...props}
    />
  );
});
export const TableHead = ({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
  <th scope="col" className={cn('h-control-md whitespace-nowrap px-3.5 text-left align-middle text-xs font-medium text-fg-secondary', className)} {...props} />
);
export const TableCell = ({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn('px-3.5 py-2 align-middle tabular-nums', className)} {...props} />
);
export const TableCaption = ({ className, ...props }: React.HTMLAttributes<HTMLTableCaptionElement>) => (
  <caption className={cn('mt-3 pb-3 text-sm text-fg-muted', className)} {...props} />
);

/* ---------- Timeline ---------- */
export const Timeline = ({ className, ...props }: React.HTMLAttributes<HTMLOListElement>) => (
  <ol className={cn('flex flex-col', className)} {...props} />
);
export interface TimelineItemProps extends Omit<React.LiHTMLAttributes<HTMLLIElement>, 'title'> {
  title: React.ReactNode;
  /** Human time text, for example "10:42 am". */
  time?: React.ReactNode;
  /** ISO timestamp for the <time> element. */
  dateTime?: string;
  icon?: IconType;
  tone?: Tone;
  last?: boolean;
}
export function TimelineItem({ title, time, dateTime, icon: Icon = CircleDot, tone = 'neutral', last, className, children, ...props }: TimelineItemProps) {
  return (
    <li className={cn('relative flex gap-2.5 pb-4', last && 'pb-0', className)} {...props}>
      {!last ? <span aria-hidden className="absolute top-7 bottom-0 left-3.5 w-px -translate-x-1/2 bg-border" /> : null}
      <span className={cn('z-0 flex size-7 shrink-0 items-center justify-center', badgeVariants({ tone }), 'h-7 rounded-pill p-0')}>
        <Icon aria-hidden className="size-icon-sm" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-sm font-semibold">{title}</p>
          {time ? (
            <time dateTime={dateTime} className="text-xs text-fg-muted">
              {time}
            </time>
          ) : null}
        </div>
        {children ? <div className="text-sm text-fg-secondary">{children}</div> : null}
      </div>
    </li>
  );
}

/* ---------- PhotoThumb ---------- */
export interface PhotoThumbProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onClick'> {
  src: string;
  alt: string;
  state?: 'ready' | 'uploading' | 'error';
  onOpen?: () => void;
  onRemove?: () => void;
}
export function PhotoThumb({ src, alt, state = 'ready', onOpen, onRemove, className, ...props }: PhotoThumbProps) {
  return (
    <div className={cn('relative size-24 shrink-0 overflow-hidden rounded-md bg-surface-inset', className)} {...props}>
      <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={onOpen ? `View photo: ${alt}` : undefined} className="block size-full disabled:cursor-default">
        <img src={src} alt={alt} className="size-full object-cover" />
      </button>
      {state === 'uploading' ? (
        <div role="status" className="absolute inset-0 flex items-center justify-center bg-scrim text-on-scrim">
          <span className="barrow-spin inline-block size-icon-md rounded-pill border-2 border-on-scrim border-t-transparent" />
          <span className="sr-only">Uploading photo</span>
        </div>
      ) : null}
      {state === 'error' ? (
        <div role="alert" className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-danger px-1.5 py-1 text-xs font-semibold text-danger-fg">
          <CircleAlert aria-hidden className="size-icon-sm" />
          Failed
        </div>
      ) : null}
      {onRemove ? (
        <IconButton label={`Remove photo: ${alt}`} size="sm" variant="secondary" onClick={onRemove} className="absolute top-1 right-1 size-control-sm">
          <X aria-hidden className="size-icon-sm" />
        </IconButton>
      ) : null}
    </div>
  );
}
