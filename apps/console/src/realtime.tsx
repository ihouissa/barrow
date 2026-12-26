import { ISSUE_KIND_LABELS, type IssueKind } from '@barrow/shared';
import { useToast } from '@barrow/ui';
import { useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { api } from './api/client';
import { API_URL } from './config';
import { useSession } from './session';

const REFRESH: Record<string, string[]> = {
  'note.created': ['notes', 'numbers'], 'note.changed': ['notes'], 'issue.created': ['issues', 'numbers'], 'issue.updated': ['issues', 'issue', 'notes', 'numbers'],
  'news.new': ['news'], 'news.read': ['news', 'readers', 'numbers'], 'news.pending': ['news'], 'chat.message': ['rooms', 'messages'], 'chat.invited': ['invitations'], 'people.pending': ['requests', 'people'], 'me.updated': ['me'],
};
const Ctx = React.createContext(true);
/** False while the live connection is down. */
export const useLive = () => React.useContext(Ctx);

/** One live connection per company. Events carry ids only, so each one just refreshes the lists it touches. */
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { company } = useSession();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [live, setLive] = React.useState(true);
  const companyId = company?.companyId;
  React.useEffect(() => {
    if (!companyId) return;
    let es: EventSource | null = null;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const again = (ms: number) => { setLive(false); if (!stopped) retry = setTimeout(() => void connect(), ms); };
    const connect = async () => {
      try {
        const { ticket } = await api<{ ticket: string }>('/v1/stream/ticket', { method: 'POST' });
        if (stopped) return;
        es = new EventSource(`${API_URL}/v1/stream?ticket=${encodeURIComponent(ticket)}`);
        es.addEventListener('hello', () => setLive(true));
        es.onerror = () => { es?.close(); again(3000); }; // a ticket works once: get a new one
        for (const [name, keys] of Object.entries(REFRESH)) es.addEventListener(name, (ev) => {
          for (const k of keys) void qc.invalidateQueries({ queryKey: [k] });
          const d = JSON.parse((ev as MessageEvent<string>).data) as { kind?: IssueKind; priority?: string };
          if (name === 'issue.created') toast({ title: `New issue: ${ISSUE_KIND_LABELS[d.kind!]}`, tone: d.priority === 'urgent' ? 'danger' : 'info' });
          if (name === 'news.pending') toast({ title: 'News is waiting for approval', tone: 'warning' });
        });
      } catch { again(5000); }
    };
    void connect();
    return () => { stopped = true; es?.close(); clearTimeout(retry); };
  }, [companyId, qc, toast]);
  return <Ctx.Provider value={live}>{children}</Ctx.Provider>;
}
