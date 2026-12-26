import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useOutletContext } from 'react-router';
import { http } from './api';
import { SYNC_TAG } from './config';
import type { Queued } from './db';
import { flushQueue, listQueue, type FlushResult } from './queue-core';
import { useSession } from './session';

/** Ask the browser to flush the queue in the background (Chrome and Edge). Returns false where unsupported. */
export async function registerBackgroundSync(): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sync = (reg as unknown as { sync?: { register(tag: string): Promise<void> } } | undefined)?.sync;
    if (!sync) return false;
    await sync.register(SYNC_TAG);
    return true;
  } catch {
    return false;
  }
}

const refetch = (qc: QueryClient) => { for (const k of ['notes', 'note', 'issues']) void qc.invalidateQueries({ queryKey: [k] }); };

/** The pending queue for this user, plus a flush that runs on reconnect, app open and when the worker reports it flushed. */
export function useQueue() {
  const { me } = useSession();
  const userId = me?.user.id;
  const qc = useQueryClient();
  const [items, setItems] = useState<Queued[]>([]);
  /** Phone id to server id, for things sent while this page is open. */
  const sent = useRef(new Map<string, string>());

  const reload = useCallback(async () => {
    if (userId) setItems(await listQueue(userId));
  }, [userId]);

  const flush = useCallback(async (): Promise<FlushResult | null> => {
    if (!userId || !navigator.onLine) return null;
    const res = await flushQueue(http, userId, () => void reload());
    await reload();
    for (const s of res.sent) sent.current.set(s.queuedId, s.remoteId);
    if (res.sent.length) refetch(qc);
    // Big files go on by themselves. Nobody waits for them.
    void flushQueue(http, userId, () => void reload(), 'files').then(async (f) => { await reload(); if (f.sent.length) refetch(qc); });
    return res;
  }, [userId, reload, qc]);

  useEffect(() => {
    void reload();
    void flush();
    const onOnline = () => void flush();
    const onVisible = () => document.visibilityState === 'visible' && void flush();
    const onMsg = (e: MessageEvent) => (e.data?.type === 'queue-flushed' ? (void reload(), refetch(qc)) : undefined);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMsg);
    };
  }, [flush, reload, qc]);

  const sentAs = useCallback((id: string) => sent.current.get(id), []);
  return { items, reload, flush, sentAs };
}

/** The queue created once in <Layout>, shared with the screens through the router outlet. */
export const useQueueCtx = () => useOutletContext<ReturnType<typeof useQueue>>();
