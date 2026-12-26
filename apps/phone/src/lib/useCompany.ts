import { DEFAULT_SETTINGS, dayOf } from '@barrow/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useSite } from './session';

/** Company settings for the site on screen, with today's date in its time zone. */
export function useCompany() {
  const { site } = useSite();
  const q = useQuery({ queryKey: ['settings', site.companyId], queryFn: api.settings, staleTime: 10 * 60_000 });
  const s = q.data ?? DEFAULT_SETTINGS;
  return { timeZone: s.timeZone, emergencyNumber: s.emergencyNumber, siteContact: s.siteContact, today: dayOf(Date.now(), s.timeZone) };
}
