import { useState } from 'react';
import type { QueuedBody, Voice } from './db';
import { enqueue, getQueued, type PhotoInput } from './queue-core';
import { useSite } from './session';
import { registerBackgroundSync, useQueueCtx } from './useQueue';

export type SendResult = { state: 'sent'; id: string; queuedId: string; photosRefused: number } | { state: 'waiting'; queuedId: string } | { state: 'failed'; error: string };

/** Save on the phone first, then send. One way for good signal and for none, so nothing is lost if the app closes. */
export function useSend() {
  const { me, site } = useSite();
  const queue = useQueueCtx();
  const [busy, setBusy] = useState(false);
  const send = async (item: QueuedBody, photos: PhotoInput[], voice?: Voice): Promise<SendResult> => {
    setBusy(true);
    try {
      const { id } = await enqueue({ userId: me.user.id, companyId: site.companyId, item, photos, voice });
      const find = async () => (await queue.flush())?.sent.find((s) => s.queuedId === id);
      // A send that was already running did not know about this item: go once more.
      const sent = (await find()) ?? ((await getQueued(id))?.attempts === 0 ? await find() : undefined);
      await queue.reload();
      if (sent) return { state: 'sent', id: sent.remoteId, queuedId: id, photosRefused: sent.photosRefused };
      const left = await getQueued(id);
      if (left?.status === 'failed') return { state: 'failed', error: left.lastError ?? '' };
      void registerBackgroundSync();
      return { state: 'waiting', queuedId: id };
    } finally {
      setBusy(false);
    }
  };
  return { send, busy };
}
