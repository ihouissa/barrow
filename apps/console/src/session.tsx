import { DEFAULT_SETTINGS, atLeast, dayOf, isConsoleRole, type Me, type Role, type Settings, type Site } from '@barrow/shared';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';
import { api, setApiCompany } from './api/client';
import { useAuth } from './auth/auth';

type Membership = Me['memberships'][number];
const KEY = 'barrow.console.place';
const stored = () => { try { return window.localStorage.getItem(KEY); } catch { return null; } };

interface SessionState {
  me: Me;
  /** Companies where this person runs things. */
  companies: Membership[];
  company: Membership | null;
  sites: Site[];
  /** null = all sites of the company. */
  site: Site | null;
  /** Pass a site id, or a company id for all its sites. */
  setPlace: (id: string) => void;
  role: Role | null;
  can: (min: Role) => boolean;
  timeZone: string;
  today: string;
}
const Ctx = React.createContext<SessionState | null>(null);
export const useSession = () => {
  const c = React.useContext(Ctx);
  if (!c) throw new Error('useSession outside SessionGate');
  return c;
};

/** Loads who is signed in and picks the company and site. Children render once that is known. */
export function SessionGate({ loading, error, children }: { loading: React.ReactNode; error: (e: unknown, retry: () => void) => React.ReactNode; children: React.ReactNode }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['me', user?.profile.sub], queryFn: () => api<Me>('/v1/me', { noCompany: true }), enabled: !!user, retry: false });
  const [place, setPlaceState] = React.useState(stored);

  const companies = React.useMemo(() => (q.data?.memberships ?? []).filter((m) => m.status === 'active' && isConsoleRole(m.role)), [q.data]);
  const company = companies.find((m) => m.companyId === place || m.sites.some((s) => s.id === place)) ?? companies[0] ?? null;
  const live = company?.sites.filter((s) => s.status === 'active') ?? [];
  // With no choice yet, or only one site, open on a site rather than on "all".
  const site = company?.sites.find((s) => s.id === place) ?? (place === company?.companyId && live.length > 1 ? null : (live[0] ?? null));
  setApiCompany(company?.companyId ?? null); // before children render, so their first request carries it

  const settings = useQuery({ queryKey: ['public-settings', company?.companyId], queryFn: () => api<Pick<Settings, 'timeZone'>>('/v1/settings/public'), enabled: !!company, staleTime: 600_000 });
  const timeZone = settings.data?.timeZone ?? DEFAULT_SETTINGS.timeZone;

  const setPlace = React.useCallback((id: string) => {
    try { window.localStorage.setItem(KEY, id); } catch { /* storage can be blocked */ }
    setPlaceState(id);
  }, []);
  if (q.isError) return <>{error(q.error, () => void q.refetch())}</>;
  if (!q.data) return <>{loading}</>;
  const role = company?.role ?? null;
  return <Ctx.Provider value={{ me: q.data, companies, company, sites: company?.sites ?? [], site, setPlace, role, can: (min) => !!role && atLeast(role, min), timeZone, today: dayOf(Date.now(), timeZone) }}>{children}</Ctx.Provider>;
}
/** For pages behind a role check, where a company is always chosen. */
export function useCompany() {
  const s = useSession();
  if (!s.company) throw new Error('useCompany without a company');
  return { ...s, company: s.company, companyId: s.company.companyId, siteId: s.site?.id };
}
