import { PHOTO_LIMITS } from '@barrow/shared';
import { Button, PhotoThumb } from '@barrow/ui';
import { Camera, Images } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { checkPhoto, shrinkPhoto } from '../lib/photos';

export interface Picked { id: string; file: File; url: string }

/** Photos chosen for something not sent yet. The camera is one tap. */
export function usePhotos() {
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [error, setError] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach(URL.revokeObjectURL), []);
  const add = async (files: FileList | null) => {
    setError(null);
    const next = [...photos];
    for (const raw of Array.from(files ?? [])) {
      const file = await shrinkPhoto(raw);
      const ok = checkPhoto(file, next.length);
      if (!ok.ok) { setError(ok.reason); continue; }
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      next.push({ id: crypto.randomUUID(), file, url });
    }
    setPhotos(next);
  };
  const remove = (id: string) => { setPhotos((ps) => ps.filter((p) => p.id !== id)); setError(null); };
  const read = () => Promise.all(photos.map(async (p) => ({ name: p.file.name || 'photo.jpg', type: p.file.type, data: await p.file.arrayBuffer() })));
  return { photos, error, add, remove, read };
}

function Pick({ label, icon: Icon, camera, onFiles }: { label: string; icon: typeof Camera; camera?: boolean; onFiles: (f: FileList | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" hidden accept={PHOTO_LIMITS.mimeTypes.join(',')} capture={camera ? 'environment' : undefined} multiple={!camera} data-testid={camera ? 'camera' : 'gallery'}
        onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
      <Button variant="secondary" size="tap" className="flex-1 px-3" onClick={() => ref.current?.click()}><Icon aria-hidden className="size-icon-md" />{label}</Button>
    </>
  );
}

export function PhotoPicker({ value: { photos, error, add, remove } }: { value: ReturnType<typeof usePhotos> }) {
  return (
    <div className="flex flex-col gap-3">
      {photos.length ? <div className="flex flex-wrap gap-2">{photos.map((p, i) => <PhotoThumb key={p.id} src={p.url} alt={`Photo ${i + 1}`} onRemove={() => remove(p.id)} />)}</div> : null}
      {photos.length < PHOTO_LIMITS.maxPerItem ? <div className="flex gap-2"><Pick label="Take photo" icon={Camera} camera onFiles={(f) => void add(f)} /><Pick label="Choose" icon={Images} onFiles={(f) => void add(f)} /></div> : null}
      {error ? <p role="alert" className="font-medium text-danger-tint-fg">{error}</p> : null}
    </div>
  );
}
