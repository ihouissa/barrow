import { API_URL } from './config';
import { api } from './api';

const EVENTS = ['news.new', 'news.pending', 'news.read', 'note.created', 'note.changed', 'issue.created', 'issue.updated', 'chat.message', 'me.updated'] as const;
export type StreamEvent = (typeof EVENTS)[number];

/**
 * Server-Sent Events with a short-lived ticket. Reconnects with a new ticket on error.
 * Returns a stop function.
 */
export function openStream(onEvent: (name: StreamEvent, data: Record<string, unknown>) => void, onState?: (connected: boolean) => void): () => void {
  let es: EventSource | null = null;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const connect = async () => {
    if (stopped) return;
    try {
      const { ticket } = await api.streamTicket();
      if (stopped) return;
      es = new EventSource(`${API_URL}/v1/stream?ticket=${encodeURIComponent(ticket)}`);
      es.addEventListener('hello', () => onState?.(true));
      for (const name of EVENTS) {
        es.addEventListener(name, (e) => {
          try {
            onEvent(name, JSON.parse((e as MessageEvent<string>).data));
          } catch {
            /* ignore malformed event */
          }
        });
      }
      es.onerror = () => {
        onState?.(false);
        es?.close(); // Close so we can fetch a fresh ticket; the old one expires in 60 s.
        retry = setTimeout(connect, 3000);
      };
    } catch {
      onState?.(false);
      retry = setTimeout(connect, 5000);
    }
  };
  void connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    es?.close();
  };
}
