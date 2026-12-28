import { Banner, PhoneHeader, PhoneShell, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, TabBar, TabBarItem, useToast } from '@barrow/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronsUpDown, CircleUser, CloudOff, Megaphone, MessagesSquare, Plus, StickyNote, TriangleAlert, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Outlet, useHref, useLocation, useNavigate } from 'react-router';
import { api } from '../lib/api';
import { useOnline } from '../lib/online';
import { useSession, useSite } from '../lib/session';
import { openStream } from '../lib/sse';
import { useQueue } from '../lib/useQueue';
import { RecorderProvider } from './Recorder';

function Tab({ to, icon, label, badge }: { to: string; icon: typeof Megaphone; label: string; badge?: number }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const active = to === '/' ? pathname === '/' || pathname.startsWith('/notes') : pathname.startsWith(to);
  return <TabBarItem icon={icon} label={label} badge={badge} active={active} href={useHref(to)} onClick={(e) => { e.preventDefault(); nav(to); }} />;
}

/** One live connection while the app is open. Events carry ids only; each one refreshes the lists it touches. */
function useLive() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { site } = useSite();
  useEffect(() => {
    const refresh = (...keys: string[]) => keys.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
    const stop = openStream((name) => {
      if (name === 'news.new') { refresh('news', 'news-stats'); toast({ title: 'New site news', description: 'Open News to read it.', tone: 'info' }); }
      else if (name.startsWith('news.')) refresh('news-stats', 'readers');
      else if (name.startsWith('note.')) refresh('notes', 'note');
      else if (name.startsWith('issue.')) refresh('issues', 'issue', 'note');
      else if (name === 'chat.message') refresh('rooms', 'messages');
      else refresh('me');
    });
    const onMessage = (e: MessageEvent) => { if (e.data?.type === 'news-changed') refresh('news'); };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => { stop(); navigator.serviceWorker?.removeEventListener('message', onMessage); };
  }, [site.companyId, qc, toast]);
}

function SitePicker() {
  const { site } = useSite();
  const { sites, setSite } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-tap min-w-0 flex-1 items-center gap-2 text-left">
        <span className="min-w-0">
          <span className="block truncate text-lg leading-tight font-semibold">{site.name}</span>
          <span className="block truncate text-sm leading-tight text-fg-muted">{site.companyName}</span>
        </span>
        <ChevronsUpDown aria-hidden className="size-icon-sm shrink-0 text-fg-muted" />
        <span className="sr-only">Change site</span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-w-md px-4">
          <SheetHeader><SheetTitle>Your sites</SheetTitle><SheetDescription className="sr-only">Choose the site you are on.</SheetDescription></SheetHeader>
          <ul className="flex flex-col gap-2">
            {sites.map((s) => (
              <li key={s.id}>
                <button type="button" aria-pressed={s.id === site.id} onClick={() => { setSite(s.id); setOpen(false); }} className={`flex min-h-tap w-full items-center gap-3 rounded-md px-4 py-2 text-left ${s.id === site.id ? 'fam-chosen' : 'hover:bg-surface-inset'}`}>
                  <span className="min-w-0 flex-1"><span className="block font-medium">{s.name}</span><span className="block text-sm text-fg-secondary">{s.companyName}</span></span>
                  {s.id === site.id ? <Check aria-hidden className="size-icon-md shrink-0 text-link" /> : null}
                </button>
              </li>
            ))}
          </ul>
          <Link to="/join" onClick={() => setOpen(false)} className="mt-3 flex min-h-tap items-center gap-2 px-4 font-medium text-link"><Plus aria-hidden className="size-icon-md" />Join another site</Link>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** The one offline message. It also says how much is waiting. */
export function OfflineBanner({ waiting, className }: { waiting: number; className?: string }) {
  return (
    <Banner tone="warning" icon={CloudOff} title="No signal" className={className}>
      {waiting ? `${waiting} saved on this phone. ${waiting === 1 ? 'It goes' : 'They go'} out by ${waiting === 1 ? 'itself' : 'themselves'} when the signal is back.` : 'You can still speak and write. It is saved on this phone and goes out when the signal is back.'}
    </Banner>
  );
}

export function Layout() {
  const online = useOnline();
  const { site, stale } = useSite();
  useLive();
  const queue = useQueue();
  const news = useQuery({ queryKey: ['news', site.id], queryFn: () => api.news(site.id), enabled: online });
  const unread = news.data?.filter((n) => !n.readAt).length;
  const { pathname } = useLocation();
  useEffect(() => { if (pathname !== '/chat') window.scrollTo(0, 0); }, [pathname]); // the chat opens at its newest message by itself; braces matter: new browsers return a promise here

  return (
    <PhoneShell
      className="mx-auto max-w-md"
      header={<PhoneHeader><SitePicker />{online ? null : <span className="flex shrink-0 items-center gap-1.5 rounded-sm bg-warning-tint px-2.5 py-1 text-sm font-medium text-warning-tint-fg"><WifiOff aria-hidden className="size-icon-sm" />No signal</span>}</PhoneHeader>}
      tabBar={
        <TabBar label="Main">
          <Tab to="/" icon={StickyNote} label="Notes" />
          <Tab to="/issues" icon={TriangleAlert} label="Issues" />
          <Tab to="/news" icon={Megaphone} label="News" badge={unread || undefined} />
          <Tab to="/chat" icon={MessagesSquare} label="Chat" />
          <Tab to="/me" icon={CircleUser} label="Me" />
        </TabBar>
      }
    >
      {!online ? <OfflineBanner waiting={queue.items.length} className="mb-4" /> : stale ? <Banner tone="warning" className="mb-4">No connection to Barrow. You see what was saved before.</Banner> : null}
      <RecorderProvider queue={queue}><Outlet context={queue} /></RecorderProvider>
    </PhoneShell>
  );
}
