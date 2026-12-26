import { useQuery } from '@tanstack/react-query';
import { api } from './api/client';

/** Everybody on a site, as choices for "who fixes it". */
export function usePeople(siteId: string) {
  const q = useQuery({ queryKey: ['site-people', siteId], queryFn: () => api<{ userId: string; name: string; trade: string | null; employer: string | null }[]>(`/v1/sites/${siteId}/people`) });
  return { options: (q.data ?? []).map((p) => ({ value: p.userId, label: [p.name, p.trade].filter(Boolean).join(', ') })) };
}
