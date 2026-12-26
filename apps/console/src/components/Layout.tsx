import { Avatar, Banner, BarrowLogo, BarrowMark, Button, ConsoleShell, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, NavBar, NavBarItem } from '@barrow/ui';
import { ROLE_LABELS, type Role } from '@barrow/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChartColumn, ChevronsUpDown, LogOut, Megaphone, MessagesSquare, Server, StickyNote, Sun, TriangleAlert, Users, WifiOff } from 'lucide-react';
import * as React from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { api } from '../api/client';
import { useAuth } from '../auth/auth';
import { useLive } from '../realtime';
import { useSession } from '../session';
import { useTheme, type ThemePref } from '../theme';

const PAGES: { to: string; label: string; icon: typeof Sun; min?: Role }[] = [
  { to: '/', label: 'Today', icon: Sun }, { to: '/notes', label: 'Notes', icon: StickyNote }, { to: '/issues', label: 'Issues', icon: TriangleAlert }, { to: '/news', label: 'News', icon: Megaphone }, { to: '/chat', label: 'Chat', icon: MessagesSquare }, { to: '/numbers', label: 'Numbers', icon: ChartColumn },
  { to: '/people', label: 'People', icon: Users, min: 'manager' }, { to: '/company', label: 'Company', icon: Building2, min: 'manager' },
];

/** The site is the biggest word on the page: everything below is about it. */
function PlacePicker() {
  const { companies, company, site, setPlace } = useSession();
  if (!company) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex min-h-control-md w-full min-w-0 items-center gap-2 rounded-md px-3 py-2 text-left transition-colors duration-fast ease-standard hover:bg-surface-inset lg:border lg:border-border lg:bg-surface-card lg:hover:bg-surface-inset">
          <span className="min-w-0"><span className="block truncate text-sm leading-tight font-medium lg:whitespace-normal">{site?.name ?? 'All sites'}</span><span className="block truncate text-xs leading-snug text-fg-muted">{company.companyName}</span></span>
          <ChevronsUpDown aria-hidden className="ml-auto size-icon-sm shrink-0 text-fg-muted" /><span className="sr-only">Change site</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-72">
        <DropdownMenuRadioGroup value={site?.id ?? company.companyId} onValueChange={setPlace}>
          {companies.map((c) => {
            const live = c.sites.filter((s) => s.status === 'active');
            return (
              <React.Fragment key={c.id}>
                <DropdownMenuLabel>{c.companyName}</DropdownMenuLabel>
                {live.length > 1 ? <DropdownMenuRadioItem value={c.companyId}>All sites</DropdownMenuRadioItem> : null}
                {live.map((s) => <DropdownMenuRadioItem key={s.id} value={s.id}>{s.name}</DropdownMenuRadioItem>)}
              </React.Fragment>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Account() {
  const { me, role } = useSession();
  const { signOut } = useAuth();
  const { pref, setPref } = useTheme();
  const name = me.user.displayName ?? me.user.email ?? 'You';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" aria-label={`Menu for ${name}`} className="flex min-h-control-md items-center gap-3 rounded-pill text-left transition-colors duration-fast ease-standard lg:w-full lg:rounded-md lg:px-3 lg:py-2 lg:hover:bg-surface-inset"><Avatar name={name} size="sm" /><span className="hidden min-w-0 lg:block"><span className="block truncate text-sm font-medium">{name}</span>{role ? <span className="block text-xs text-fg-muted">{ROLE_LABELS[role]}</span> : null}</span></button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel><span className="block text-md text-fg">{name}</span>{role ? ROLE_LABELS[role] : me.user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup aria-label="Colours" value={pref} onValueChange={(v) => setPref(v as ThemePref)}>
          <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem><DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem><DropdownMenuRadioItem value="system">Same as this device</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}><LogOut aria-hidden className="size-icon-sm" />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Layout() {
  const { company, can, me } = useSession();
  const { pathname } = useLocation();
  const live = useLive();
  const requests = useQuery({ queryKey: ['requests', company?.companyId], queryFn: () => api<unknown[]>('/v1/admin/join-requests'), enabled: can('manager') });
  const pages = [...(company ? PAGES.filter((p) => !p.min || can(p.min)) : []), ...(me.user.isPlatformAdmin ? [{ to: '/platform', label: 'Platform', icon: Server }] : [])];
  return (
    <ConsoleShell
      logo={<Link to="/" aria-label="Barrow, today" className="rounded-sm"><BarrowLogo className="hidden lg:inline-flex" /><BarrowMark aria-hidden className="h-6 lg:hidden" /></Link>}
      place={company ? <PlacePicker /> : null}
      nav={pages.length > 1 ? <NavBar label="Pages">{pages.map((p) => <NavBarItem key={p.to} icon={p.icon} active={p.to === '/' ? pathname === '/' : pathname.startsWith(p.to)} count={p.to === '/people' ? requests.data?.length : undefined}><Link to={p.to}>{p.label}</Link></NavBarItem>)}</NavBar> : null}
      status={live ? null : <span role="status" className="flex items-center gap-2 text-sm text-fg-secondary lg:px-3"><WifiOff aria-hidden className="size-icon-sm" />Connecting</span>}
      account={<Account />}
    >
      <Outlet />
    </ConsoleShell>
  );
}

export function SignedOut({ error, onSignIn }: { error: string | null; onSignIn: () => void }) {
  return (
    <main className="barrow-enter flex min-h-dvh items-center justify-center bg-surface-page px-6 py-8 text-fg">
      <div className="w-full max-w-sm">
        <BarrowMark aria-hidden className="h-14" />
        <h1 className="mt-6 text-3xl leading-none">Barrow</h1>
        <p className="mt-4 text-lg text-fg-secondary">What was done, what is wrong, and what is on today. For everybody on site.</p>
        {error ? <Banner tone="danger" title="Sign-in did not finish" className="mt-6">Try again.</Banner> : null}
        <Button size="tap" block className="mt-6 text-lg" onClick={onSignIn}>Sign in</Button>
      </div>
    </main>
  );
}
