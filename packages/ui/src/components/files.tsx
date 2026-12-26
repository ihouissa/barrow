import { Download, FileText } from 'lucide-react';
import * as React from 'react';
import type { Evidence } from '@barrow/shared';
import { cn } from '../lib/cn';
import { minutes } from './voice';

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${Math.round(bytes / 1024 / 1024)} MB`);

function Video({ file, src, poster, about }: { file: Evidence; src: string; poster?: string; about: string }) {
  const [problem, setProblem] = React.useState(false);
  return (
    <figure className="flex flex-col gap-1">
      <video controls playsInline preload="none" src={src} poster={poster} aria-label={`Video: ${about}`} onError={() => setProblem(true)} onPlaying={() => setProblem(false)} className="aspect-video w-full rounded-md bg-surface-inverse object-contain" />
      {problem ? <p role="alert" className="text-sm font-medium text-danger-tint-fg">It does not play right now. Check your signal, then open this page again.</p> : <figcaption className="text-sm text-fg-muted">Video, {minutes(file.seconds ?? 0)}, {fileSize(file.bytes)}</figcaption>}
    </figure>
  );
}

/** Videos and documents on a note or an issue. A video loads only when somebody plays it. */
export function FileList({ files, about, link = (p) => p, className }: { files: Evidence[]; about: string; /** Turn an API path into a full address. */ link?: (path: string) => string; className?: string }) {
  if (!files.length) return null;
  return (
    <ul aria-label="Videos and files" className={cn('flex flex-col gap-2', className)}>
      {files.map((f) => (
        <li key={f.id}>
          {f.kind === 'video' ? <Video file={f} src={link(f.url)} poster={f.posterUrl ? link(f.posterUrl) : undefined} about={about} /> : (
            <a href={link(f.url)} download={f.name} className="flex min-h-tap items-center gap-2.5 rounded-md border border-border-control bg-surface-card px-3 py-1.5 transition-colors duration-fast ease-standard hover:bg-surface-inset">
              <FileText aria-hidden className="size-icon-md shrink-0" />
              <span className="min-w-0 flex-1"><span dir="auto" className="block truncate font-medium">{f.name}</span><span className="block text-sm text-fg-secondary">{fileSize(f.bytes)}</span></span>
              <Download aria-hidden className="size-icon-md shrink-0 text-fg-secondary" /><span className="sr-only">Download</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
