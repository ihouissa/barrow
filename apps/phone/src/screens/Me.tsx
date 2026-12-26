import { NEWS_KINDS, NEWS_KIND_LABELS, ROLE_LABELS } from '@barrow/shared';
import { Badge, Banner, Button, Checkbox, Switch, ToggleGroup, ToggleGroupItem, useToast, type ThemePref } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { Bell, Download, LogOut, Phone, Plus, Share } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Loaded, Title } from '../components/bits';
import { api } from '../lib/api';
import { useInstall } from '../lib/install';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push';
import { useSite } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useCompany } from '../lib/useCompany';
import { useQueueCtx } from '../lib/useQueue';
import { useSave } from '../lib/useSave';

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="flex flex-col gap-3 border-t border-border pt-5"><h2 className="text-lg leading-tight">{title}</h2>{children}</section>;

function Notifications() {
  const { toast } = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void pushState().then(setState), []);
  const run = async (fn: () => Promise<PushState>) => {
    setBusy(true);
    try { setState(await fn()); } catch { toast({ title: 'That did not work', description: 'Try again in a moment.', tone: 'danger' }); } finally { setBusy(false); }
  };
  return (
    <Section title="News on this phone">
      {state === 'unsupported' ? <p>This browser cannot show news when the app is closed. On an iPhone, add Barrow to your home screen first.</p>
        : state === 'blocked' ? <Banner tone="warning" title="Notifications are blocked">Allow them for Barrow in your phone settings.</Banner>
          : state === 'on' ? <><p className="flex items-center gap-2 font-medium"><Bell aria-hidden className="size-icon-md" />News reaches this phone, also when the app is closed.</p><Button variant="secondary" size="tap" loading={busy} onClick={() => void run(disablePush)}>Turn off</Button></>
            : <><p>Get site news when the app is closed.</p><Button size="tap" loading={busy} onClick={() => void run(enablePush)}><Bell aria-hidden className="size-icon-md" />Turn on</Button></>}
    </Section>
  );
}

function Topics() {
  const { site } = useSite();
  const q = useQuery({ queryKey: ['topics', site.companyId], queryFn: api.topics });
  const save = useSave(api.setTopics, { refresh: ['topics'] });
  return (
    <Section title="What news do you want?">
      <Loaded query={q} rows={1}>
        {({ topics }) => (
          <>
            <Switch label="Everything" hint="Urgent news always reaches you." checked={topics === null} onCheckedChange={(on) => save.mutate(on ? null : [...NEWS_KINDS])} />
            {topics ? <div role="group" aria-label="Topics" className="flex flex-col">{NEWS_KINDS.map((k) => <Checkbox key={k} label={NEWS_KIND_LABELS[k]} checked={topics.includes(k)} onCheckedChange={(on) => save.mutate(on ? [...topics, k] : topics.filter((x) => x !== k))} />)}</div> : null}
          </>
        )}
      </Loaded>
    </Section>
  );
}

function Colours() {
  const { pref, setPref } = useTheme();
  return (
    <Section title="Colours">
      <ToggleGroup type="single" track aria-label="Colours" value={pref} onValueChange={(v) => v && setPref(v as ThemePref)}>
        <ToggleGroupItem value="light" variant="view">Light</ToggleGroupItem><ToggleGroupItem value="dark" variant="view">Dark</ToggleGroupItem><ToggleGroupItem value="system" variant="view">Like phone</ToggleGroupItem>
      </ToggleGroup>
    </Section>
  );
}

export function Me() {
  const { me, signOut } = useSite();
  const { siteContact } = useCompany();
  const install = useInstall();
  const queue = useQueueCtx();
  const phone = siteContact && /\+?[\d\s()-]{6,}/.exec(siteContact)?.[0];
  return (
    <div className="flex flex-col gap-5">
      <Title>{me.user.displayName ?? 'You'}</Title>
      <Section title="Your sites">
        <ul className="flex flex-col divide-y divide-border">
          {me.memberships.filter((m) => m.status === 'active').map((m) => <li key={m.id} className="py-2.5"><p className="flex items-center justify-between gap-2 font-medium">{m.companyName}<Badge>{ROLE_LABELS[m.role]}</Badge></p><p className="text-fg-secondary">{m.sites.map((s) => s.name).join(', ')}</p></li>)}
          {me.requests.map((r) => <li key={r.siteId} className="py-2.5"><p className="font-medium">{r.siteName}</p><p className="text-fg-secondary">{r.status === 'pending' ? 'Waiting for the site manager' : 'The site manager said no'}</p></li>)}
        </ul>
        <Button asChild variant="secondary" size="tap"><Link to="/join"><Plus aria-hidden className="size-icon-md" />Join another site</Link></Button>
      </Section>
      {siteContact ? <Section title="Who to call"><p className="text-lg">{siteContact}</p>{phone ? <Button asChild variant="secondary" size="tap"><a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Phone aria-hidden className="size-icon-md" />Call</a></Button> : null}</Section> : null}
      <Notifications />
      <Topics />
      <Colours />
      {!install.installed && (install.canPrompt || install.isIos) ? (
        <Section title="Put Barrow on your home screen">{install.canPrompt ? <Button size="tap" onClick={() => void install.prompt()}><Download aria-hidden className="size-icon-md" />Add it</Button> : <p className="flex items-center gap-2"><Share aria-hidden className="size-icon-md shrink-0" />Press Share, then Add to Home Screen.</p>}</Section>
      ) : null}
      {queue.items.length ? <Banner tone="warning">{queue.items.length} still on this phone. Wait for signal before you sign out.</Banner> : null}
      <Button variant="secondary" size="tap" block onClick={() => void signOut()}><LogOut aria-hidden className="size-icon-md" />Sign out</Button>
      <p className="text-center text-sm text-fg-muted">{me.user.email}</p>
    </div>
  );
}
