import * as VisuallyHiddenPrimitive from '@radix-ui/react-visually-hidden';
import { Slot } from '@radix-ui/react-slot';
import * as React from 'react';
import { cn } from '../lib/cn';
import { ToggleGroup, ToggleGroupItem } from './form';

export const VisuallyHidden = VisuallyHiddenPrimitive.Root;
type IconType = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

/* The page is not centred beside the menu: a scrollbar would move it, so pages would start at different places. */
/* ---------- Console: a menu at the side on wide screens, a bar on top on narrow ones ---------- */
export interface ConsoleShellProps { logo: React.ReactNode; place?: React.ReactNode; nav?: React.ReactNode; status?: React.ReactNode; account: React.ReactNode; children: React.ReactNode }
export function ConsoleShell({ logo, place, nav, status, account, children }: ConsoleShellProps) {
  return (
    <div className="min-h-dvh bg-surface-page text-fg lg:pl-sidebar">
      <header className="sticky top-0 z-sticky flex flex-wrap items-center gap-x-3 border-b border-border bg-surface-page px-4 lg:fixed lg:inset-y-0 lg:left-0 lg:w-sidebar lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-3 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:bg-surface-side lg:px-2 lg:py-3.5">
        <div className="flex h-topbar shrink-0 items-center lg:h-auto lg:px-2.25 lg:pb-1">{logo}</div>
        {place ? <div className="min-w-0 flex-1 lg:flex-none">{place}</div> : null}
        <div className="ml-auto flex shrink-0 items-center gap-3 lg:order-last lg:mt-auto lg:ml-0 lg:flex-col lg:items-stretch">{status}{account}</div>
        {nav ? <div className="-mx-4 w-[calc(100%+2rem)] min-w-0 lg:mx-0 lg:w-auto">{nav}</div> : null}
      </header>
      <main id="main" tabIndex={-1} className="barrow-enter mx-auto w-full max-w-6xl lg:mx-0 px-4 py-4.5 outline-none md:px-6.5 md:py-5.5">{children}</main>
    </div>
  );
}
export function NavBar({ label, className, ...props }: React.HTMLAttributes<HTMLElement> & { label: string }) {
  const nav = React.useRef<HTMLElement>(null);
  // On a narrow screen the menu scrolls sideways: keep the open page in view.
  React.useEffect(() => { const n = nav.current; const on = n?.querySelector<HTMLElement>('[aria-current="page"]'); if (n && on) n.scrollLeft = on.offsetLeft - (n.clientWidth - on.offsetWidth) / 2; });
  return <nav ref={nav} aria-label={label} className={cn('relative flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] lg:flex-col lg:gap-px lg:overflow-visible lg:p-0 [&::-webkit-scrollbar]:hidden', className)} {...props} />;
}
/** Wraps a router link. The open page has a grey shape behind it, Barrow's green on its icon, and aria-current. */
export function NavBarItem({ active, count, icon: Icon, children, className }: { active?: boolean; count?: number; icon?: IconType; children: React.ReactElement<{ children?: React.ReactNode }>; className?: string }) {
  return (
    <Slot
      aria-current={active ? 'page' : undefined}
      className={cn('flex h-control-md shrink-0 items-center gap-2.25 rounded-md px-2.25 text-md font-medium transition-colors duration-fast ease-standard', active ? 'bg-brand-tint text-brand-tint-fg' : 'text-fg-secondary hover:bg-surface-inset hover:text-fg', className)}
    >
      {React.cloneElement(children, {}, <>{Icon ? <Icon aria-hidden className={cn('hidden size-icon-md lg:block', active && 'text-accent')} /> : null}{children.props.children}{count ? <Count n={count} what="waiting" className="lg:ml-auto" /> : null}</>)}
    </Slot>
  );
}
function Count({ n, what, className }: { n: number; what: string; className?: string }) {
  return <span className={cn('min-w-4.5 rounded-sm bg-marker px-1 text-center text-2xs leading-4.5 font-medium text-marker-foreground tabular-nums', className)}>{n}<span className="sr-only"> {what}</span></span>;
}

/* ---------- Phone: header, page, tab bar ---------- */
export function PhoneShell({ header, tabBar, children, className }: { header?: React.ReactNode; tabBar?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-dvh flex-col bg-surface-page text-fg', className)}>
      {header}
      <main id="main" tabIndex={-1} className="barrow-enter flex w-full flex-1 flex-col px-4 pt-2 pb-4 outline-none">{children}</main>
      {tabBar}
    </div>
  );
}
export function PhoneHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return <header className={cn('sticky top-0 z-sticky flex min-h-topbar items-center gap-2 bg-surface-page px-4 pt-[env(safe-area-inset-top)]', className)}>{children}</header>;
}
export function TabBar({ label, className, ...props }: React.HTMLAttributes<HTMLElement> & { label: string }) {
  return <nav aria-label={label} className={cn('sticky bottom-0 z-sticky flex min-h-[calc(var(--barrow-tabbar-height)+env(safe-area-inset-bottom))] items-stretch border-t border-border bg-surface-card pb-[env(safe-area-inset-bottom)]', className)} {...props} />;
}
/** Stays just above the tab bar, where the thumb is. The first button is the main action: full width and largest. Two more fit under it. */
export function ActionBar({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('bottom-above-tabbar sticky z-sticky -mx-4 mt-auto -mb-4 fam-actions bg-surface-page px-4 py-2.5', className)} {...props} />;
}
export interface TabBarItemProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> { icon: IconType; label: string; active?: boolean; badge?: number }
export const TabBarItem = React.forwardRef<HTMLAnchorElement, TabBarItemProps>(function TabBarItem({ icon: Icon, label, active, badge, className, ...props }, ref) {
  return (
    <a
      ref={ref}
      aria-current={active ? 'page' : undefined}
      className={cn('relative flex min-w-tap flex-1 flex-col items-center justify-center gap-0.75 text-2xs font-medium focus-visible:-outline-offset-3', active ? 'text-fg' : 'text-fg-muted', className)}
      {...props}
    >
      {active ? <span aria-hidden className="absolute top-0 h-0.75 w-7 rounded-b-sm bg-accent" /> : null}
      <span className="relative flex h-5 w-14 items-center justify-center">
        <Icon aria-hidden className="size-icon-md" />
        {badge ? <Count n={badge} what="not read" className="absolute -top-1 left-1/2 ml-1" /> : null}
      </span>
      <span className="leading-none">{label}</span>
    </a>
  );
});

/* ---------- ChoiceTile: pick one with a gloved thumb ---------- */
export interface ChoiceTilesProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange' | 'dir'> { value?: string; onValueChange?: (value: string) => void }
export function ChoiceTiles({ className, ...props }: ChoiceTilesProps) {
  return <ToggleGroup type="single" className={cn('grid grid-cols-2 gap-2', className)} {...props} />;
}
export const ChoiceTile = React.forwardRef<React.ComponentRef<typeof ToggleGroupItem>, Omit<React.ComponentPropsWithoutRef<typeof ToggleGroupItem>, 'children' | 'variant'> & { icon: IconType; label: string }>(function ChoiceTile({ icon: Icon, label, className, ...props }, ref) {
  return (
    <ToggleGroupItem ref={ref} variant="tile" className={cn('min-h-tap flex-row justify-start gap-2.5 px-3 text-left text-md', className)} {...props}>
      <Icon aria-hidden className="size-icon-md shrink-0" />
      <span className="leading-tight">{label}</span>
    </ToggleGroupItem>
  );
});
