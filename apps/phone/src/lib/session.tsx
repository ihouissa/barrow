import { can as roleCan, type Me, type Permission, type Role, type Site } from '@barrow/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, setApiCompany } from './api';
import { currentUser, signOut as doSignOut } from './auth';
import { kvGet, kvSet } from './db';
import { HttpError } from './http';
import { mirrorCompany } from './session-mirror';

interface SessionValue {
  status: 'loading' | 'signed_out' | 'ready' | 'error';
  me: Me | null;
  /** Every site this person may enter, in all their companies. */
  sites: Site[];
  /** The site on screen. The company and the role follow from it. */
  site: Site | null;
  setSite: (id: string) => void;
  role: Role | null;
  can: (p: Permission) => boolean;
  /** True when a saved copy is on screen because there is no signal. */
  stale: boolean;
  refresh: () => Promise<unknown>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<SessionValue | null>(null);
export const useSession = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
};
/** For screens inside the layout, where a site is always chosen. */
export function useSite() {
  const s = useSession();
  if (!s.site || !s.me) throw new Error('useSite without a site');
  return { ...s, site: s.site, me: s.me };
}

const ME = 'me';
const SITE = 'barrow.site';
const readSite = () => { try { return localStorage.getItem(SITE); } catch { return null; } };

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [saved, setSaved] = useState<Me | null>(null);
  const [chosen, setChosen] = useState<string | null>(readSite);

  useEffect(() => {
    void (async () => {
      const u = await currentUser();
      setSaved((await kvGet<Me>(ME)) ?? null);
      setSignedIn(!!u); // an old access token can still be renewed; the first API call decides
    })();
  }, []);

  const q = useQuery({
    queryKey: [ME],
    enabled: signedIn === true,
    queryFn: async () => { const me = await api.me(); await kvSet(ME, me); return me; },
    // Somebody waiting for a "yes" sees the site open by itself.
    refetchInterval: (query) => (query.state.data?.requests.some((r) => r.status === 'pending') ? 5000 : false),
    retry: (n, err) => !(err instanceof HttpError && err.status === 401) && n < 2,
  });
  const me = q.data ?? (q.isError ? saved : null);
  useEffect(() => { if (q.error instanceof HttpError && q.error.status === 401) setSignedIn(false); }, [q.error]);

  const sites = useMemo(() => (me?.memberships ?? []).flatMap((m) => m.sites).filter((s) => s.status === 'active'), [me]);
  const site = sites.find((s) => s.id === chosen) ?? sites[0] ?? null;
  const role = me?.memberships.find((m) => m.companyId === site?.companyId)?.role ?? null;
  setApiCompany(site?.companyId ?? null); // before children render, so their first request carries it
  useEffect(() => { if (me) void mirrorCompany(me.user.id, site?.companyId ?? null); }, [me, site?.companyId]);

  const setSite = useCallback((id: string) => {
    try { localStorage.setItem(SITE, id); } catch { /* storage can be blocked: the choice then lasts for this visit */ }
    setChosen(id);
  }, []);
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: [ME] }), [qc]);

  const value: SessionValue = {
    status: signedIn === null || (signedIn && !me && q.isPending) ? 'loading' : !signedIn ? 'signed_out' : me ? 'ready' : 'error',
    me, sites, site, setSite, role, can: (p) => !!role && roleCan(role, p), stale: !q.data && !!me, refresh,
    signOut: async () => { qc.clear(); await doSignOut(); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
