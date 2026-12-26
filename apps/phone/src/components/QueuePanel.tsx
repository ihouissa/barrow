import { ISSUE_KIND_LABELS, timeAgo } from '@barrow/shared';
import { Banner, Button, Card, VoicePlayer, fileSize } from '@barrow/ui';
import { CloudUpload } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import type { Queued } from '../lib/db';
import { removeQueued, retryQueued } from '../lib/queue-core';

const evidenceName = (p: Queued['photos'][number] | undefined) => (!p ? 'File' : p.type.startsWith('image/') ? 'Photo' : `${p.type.startsWith('video/') ? 'Video' : p.name}, ${fileSize(p.data.byteLength)}`);
const nameOf = (q: Queued) => (q.evidence ? evidenceName(q.photos[0]) : q.kind === 'note' ? (q.voice ? 'Voice note' : 'Note') : ISSUE_KIND_LABELS[q.body.kind]);

/** The recording can be played while it is still on the phone. */
function OwnVoice({ q }: { q: Queued }) {
  const url = useMemo(() => (q.voice ? URL.createObjectURL(new Blob([q.voice.data], { type: q.voice.type })) : null), [q.voice]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url ? <VoicePlayer src={url} seconds={q.voice!.seconds} label="Your recording" className="mt-2 text-fg" /> : null;
}

/** What is still on this phone: waiting to go out, or refused. */
export function QueuePanel({ items, online, onChange, onSendNow }: { items: Queued[]; online: boolean; onChange: () => void; onSendNow: () => void }) {
  if (!items.length) return null;
  return (
    <section aria-label="Waiting on this phone" className="flex flex-col gap-3">
      {items.map((q) => q.status === 'failed' ? (
        <Banner key={q.id} tone="danger" title={`${nameOf(q)} was not accepted`}>
          <p>{q.lastError}</p>
          <p className="mt-1 line-clamp-2 italic">{q.body.text}</p>
          <OwnVoice q={q} />
          <div className="mt-3 flex gap-2">
            <Button variant="secondary" onClick={async () => { await retryQueued(q.id); onChange(); onSendNow(); }}>Try again</Button>
            <Button variant="ghost" onClick={async () => { await removeQueued(q.id); onChange(); }}>Delete</Button>
          </div>
        </Banner>
      ) : (
        <Card key={q.id} role="status" className="flex items-start gap-3 border-0 bg-warning-tint p-4">
          <CloudUpload aria-hidden className="mt-0.5 size-icon-md shrink-0 text-warning-tint-fg" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{online ? 'Sending' : 'Waiting for signal'}: {nameOf(q)}{q.photos.length > (q.evidence ? 1 : 0) ? `, ${q.photos.length} ${q.photos.every((p) => p.type.startsWith('image/')) ? 'photo' : 'file'}${q.photos.length > 1 ? 's' : ''}` : ''}</p>
            <p className="line-clamp-2 text-fg-secondary">{q.body.text}</p>
            <OwnVoice q={q} />
            <p className="text-sm text-fg-secondary">Saved {timeAgo(q.createdAt)}</p>
            {online && !q.evidence ? <Button variant="secondary" className="mt-2" onClick={onSendNow}>Send now</Button> : null}
          </div>
        </Card>
      ))}
    </section>
  );
}
