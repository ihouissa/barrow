// Barrow service worker (module worker): app shell cache, Web Push (ping then fetch), notification actions, Background Sync.
// Push payload is opaque: {"t":"news","id":"..."}. The content comes from GET /v1/news/{id}.
import { createHttp } from './lib/http';
import { SYNC_TAG } from './lib/config';
import { flushQueue } from './lib/queue-core';
import { readFreshToken, readCompany } from './lib/session-mirror';
import { myNewsSchema } from '@barrow/shared';

// DOM and WebWorker libs conflict in one tsconfig, so the few worker types used here are declared locally.
interface ExtEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface PushEv extends ExtEvent {
  data: { json(): unknown } | null;
}
interface NotifEv extends ExtEvent {
  action: string;
  notification: Notification & { data?: { id?: string } };
}
interface SyncEv extends ExtEvent {
  tag: string;
}
interface Client {
  url: string;
  focus(): Promise<unknown>;
  postMessage(m: unknown): void;
}
interface SW {
  registration: ServiceWorkerRegistration & { showNotification(t: string, o?: Record<string, unknown>): Promise<void> };
  clients: { claim(): Promise<void>; matchAll(o?: unknown): Promise<Client[]>; openWindow(u: string): Promise<unknown> };
  skipWaiting(): Promise<void>;
  addEventListener(type: string, l: (e: never) => void): void;
}
const sw = self as unknown as SW;

const CACHE = 'barrow-shell-1';
const http = createHttp(readFreshToken);

sw.addEventListener('install', ((e: ExtEvent) => {
  e.waitUntil(sw.skipWaiting());
}) as never);

sw.addEventListener('activate', ((e: ExtEvent) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await sw.clients.claim();
    })(),
  );
}) as never);

// ---- App shell: network first, cached copy when offline. The API is another origin and is not cached here. ----
sw.addEventListener('fetch', ((e: ExtEvent & { request: Request }) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/sw.js') return;
  (e as unknown as { respondWith(r: Promise<Response>): void }).respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok) void cache.put(req.mode === 'navigate' ? '/' : req, res.clone());
        return res;
      } catch {
        const hit = (await cache.match(req.mode === 'navigate' ? '/' : req)) ?? (await cache.match(req, { ignoreSearch: true }));
        if (hit) return hit;
        throw new Error('offline and not cached');
      }
    })(),
  );
}) as never);

// ---- Push: ping then fetch ----
sw.addEventListener('push', ((e: PushEv) => {
  e.waitUntil(showNews(e));
}) as never);

async function showNews(e: PushEv) {
  let id: string | undefined;
  try {
    const d = e.data?.json() as { t?: string; id?: string } | undefined;
    if (d?.t === 'news') id = d.id;
  } catch {
    /* opaque or empty payload */
  }
  let title = 'Site news';
  let body = 'Open Barrow to read it.';
  let urgent = false;
  if (id) {
    try {
      const company = await readCompany();
      const a = myNewsSchema.parse(await http(`/v1/news/${id}`, { companyId: company?.companyId }));
      title = `${a.urgent ? 'Urgent: ' : ''}${a.title}`;
      body = a.body;
      urgent = a.urgent;
    } catch {
      /* signed out or offline: keep the generic text (a visible notification is required for push) */
    }
  }
  await sw.registration.showNotification(title, {
    body,
    tag: id ?? 'barrow-news',
    data: { id },
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    requireInteraction: urgent,
    actions: id ? [{ action: 'read', title: "I've read this" }] : [],
  });
  for (const c of await sw.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'news-changed' });
}

sw.addEventListener('notificationclick', ((e: NotifEv) => {
  e.notification.close();
  const id = e.notification.data?.id;
  e.waitUntil(
    (async () => {
      if (e.action === 'read' && id) {
        const company = await readCompany();
        await http(`/v1/news/${id}/read`, { method: 'POST', companyId: company?.companyId }).catch(() => undefined);
        for (const c of await sw.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'news-changed' });
        return;
      }
      const wins = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = wins[0];
      if (open) {
        await open.focus();
        open.postMessage({ type: 'open-news' });
      } else await sw.clients.openWindow('/news');
    })(),
  );
}) as never);

// ---- Background Sync: flush the offline queue when the network returns, even if the app is closed ----
sw.addEventListener('sync', ((e: SyncEv) => {
  if (e.tag !== SYNC_TAG) return;
  e.waitUntil(
    (async () => {
      const company = await readCompany();
      if (!company) return;
      const res = await flushQueue(http, company.userId);
      const files = await flushQueue(http, company.userId, undefined, 'files');
      for (const c of await sw.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'queue-flushed' });
      if (res.pending + files.pending > 0) throw new Error('queue not empty: retry'); // makes the browser reschedule the sync
    })(),
  );
}) as never);
