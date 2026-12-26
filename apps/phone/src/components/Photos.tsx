import type { Photo } from '@barrow/shared';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@barrow/ui';
import { useState } from 'react';

/** Photos in a note or issue: one fills the width, more sit side by side. Tap for full size. */
export function Photos({ photos, about }: { photos: Photo[]; about: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className={photos.length === 1 ? '' : 'grid grid-cols-2 gap-1.5'}>
        {photos.map((p, i) => (
          <button key={p.id} type="button" aria-label={`Open photo ${i + 1}: ${about}`} onClick={() => setOpen(i)} className="block w-full overflow-hidden rounded-md bg-surface-inset">
            <img src={p.url} alt="" loading="lazy" className={`w-full object-cover ${photos.length === 1 ? 'aspect-[4/3]' : 'aspect-square'}`} />
          </button>
        ))}
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl p-3">
          <DialogTitle className="mb-3 pr-12">Photo {(open ?? 0) + 1} of {photos.length}</DialogTitle>
          <DialogDescription className="sr-only">{about}</DialogDescription>
          {open !== null && photos[open] ? <img src={photos[open].url} alt={about} className="max-h-[75dvh] w-full rounded-md object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
