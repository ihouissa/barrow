import { FILE_LIMITS, PHOTO_LIMITS } from '@barrow/shared';
import { Button } from '@barrow/ui';
import { Camera, Paperclip, Video } from 'lucide-react';
import { useRef, useState } from 'react';
import { checkFile, checkPhoto, shrinkPhoto } from '../lib/photos';
import { amendQueued, enqueueEvidence, getQueued } from '../lib/queue-core';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { registerBackgroundSync, useQueueCtx } from '../lib/useQueue';

const PHOTOS = PHOTO_LIMITS.mimeTypes.join(',');
const EVERYTHING = `${PHOTOS},video/*,.pdf,.docx,.xlsx`;

function Pick({ label, icon: Icon, accept, camera, busy, onFiles }: { label: string; icon: typeof Camera; accept: string; camera?: boolean; busy: boolean; onFiles: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" hidden accept={accept} capture={camera ? 'environment' : undefined} multiple={!camera} data-testid={`evidence-${label.toLowerCase()}`} onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <Button variant="secondary" className="h-tap flex-1 flex-col gap-1 px-1 text-sm" disabled={busy} onClick={() => input.current?.click()}><Icon aria-hidden className="size-icon-md" />{label}</Button>
    </>
  );
}

/**
 * Add photos, videos and documents to a note that is already saved: right after saving it, or on any later day.
 * Everything goes to the phone's own queue first, so it also works without signal and survives closing the app.
 */
export function AddEvidence({ queuedId, noteId, onAdded }: { queuedId?: string; noteId?: string | null; onAdded?: (n: number) => void }) {
  const { me, site } = useSite();
  const { today } = useCompany();
  const queue = useQueueCtx();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(0);

  const add = async (picked: File[]) => {
    if (!picked.length) return;
    setBusy(true); setError(null);
    try {
      const files = [];
      let problem: string | null = null;
      for (const raw of picked) {
        const image = raw.type.startsWith('image/');
        const file = image ? await shrinkPhoto(raw) : raw;
        const ok = image ? checkPhoto(file, 0) : checkFile(file);
        if (!ok.ok) { problem = ok.reason; continue; }
        files.push({ name: file.name || (image ? 'photo.jpg' : 'file'), type: file.type || 'application/octet-stream', data: await file.arrayBuffer() });
      }
      if (files.length) {
        // The note is still on this phone, or it is on the server already, or it left a moment ago.
        if (!(queuedId && (await amendQueued(queuedId, { photos: files })))) {
          const id = noteId ?? (queuedId && (queue.sentAs(queuedId) ?? (await getQueued(queuedId))?.remoteId));
          if (!id) throw new Error('the note is not known yet');
          await enqueueEvidence({ userId: me.user.id, companyId: site.companyId, siteId: site.id, noteDate: today, noteId: id, files });
        }
        await queue.reload();
        void queue.flush();
        void registerBackgroundSync();
        setAdded((n) => n + files.length);
        onAdded?.(files.length);
      }
      setError(problem);
    } catch {
      setError('That was not added. Try again.');
    } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Add evidence" className="flex gap-2">
        <Pick label="Photo" icon={Camera} accept={PHOTOS} camera busy={busy} onFiles={(f) => void add(f)} />
        <Pick label="Video" icon={Video} accept="video/*" camera busy={busy} onFiles={(f) => void add(f)} />
        <Pick label="Files" icon={Paperclip} accept={EVERYTHING} busy={busy} onFiles={(f) => void add(f)} />
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-danger-tint-fg">{error}</p>
        : <p role="status" className="text-sm text-fg-secondary">{busy ? 'Adding' : added ? `${added} added.` : `Videos up to ${FILE_LIMITS.maxVideoSeconds / 60} minutes. PDF, Word and Excel.`}</p>}
    </div>
  );
}
