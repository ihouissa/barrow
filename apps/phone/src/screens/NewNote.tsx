import { addDays, createNoteBody } from '@barrow/shared';
import { ActionBar, Banner, Button, DayInput, Label, Switch, Textarea, useFormErrors, useToast } from '@barrow/ui';
import { CalendarDays } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AreaPicker, Back, PinButton, Title, type Pin } from '../components/bits';
import { VoiceField } from '../components/Recorder';
import type { Voice } from '../lib/db';
import { dropDraft } from '../lib/recorder';
import { PhotoPicker, usePhotos } from '../components/PhotoPicker';
import { useOnline } from '../lib/online';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import type { Saved } from './Notes';
import { useSend } from '../lib/useSend';

/** Words or a photo is enough. Everything else is already filled in or optional. */
export function NewNote() {
  const { site, can } = useSite();
  const { today } = useCompany();
  const online = useOnline();
  const nav = useNavigate();
  const { toast } = useToast();
  const { send, busy } = useSend();
  const photos = usePhotos();
  const [params] = useSearchParams();
  const photoFirst = params.has('photo');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<Voice | null>(null);
  const [areaId, setArea] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [crew, setCrew] = useState(false);
  const [pin, setPin] = useState<Pin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { form, showError } = useFormErrors();
  const box = useRef<HTMLTextAreaElement>(null);
  const meta = useRef({ idempotencyKey: crypto.randomUUID(), clientCreatedAt: new Date().toISOString() });
  useEffect(() => { if (!photoFirst) box.current?.focus(); }, [photoFirst]);
  const ready = !!text.trim() || photos.photos.length > 0 || !!voice;

  const save = async () => {
    if (!ready) { setError('Say or write something, or add a photo.'); return showError(); }
    const body = createNoteBody.parse({ ...meta.current, siteId: site.id, areaId: areaId || null, noteDate: day ?? today, text, hasPhotos: photos.photos.length > 0, hasVoice: !!voice, visibility: crew ? 'crew' : 'site', lat: pin?.lat ?? null, lng: pin?.lng ?? null });
    const r = await send({ kind: 'note', body }, await photos.read(), voice ?? undefined);
    if (voice) await dropDraft(voice.clientRecordingId);
    if (r.state === 'failed') { setError(r.error); return showError(); }
    if (r.state === 'sent' && r.photosRefused) toast({ title: 'Note saved, but a photo was refused', description: 'You can add another one to the note.', tone: 'warning' });
    if (r.state === 'waiting') toast({ title: 'Saved on this phone', description: 'It goes out when the signal is back.', tone: 'warning' });
    // Home says "Note saved" and offers to add photos, videos and files.
    nav('/', { replace: true, state: { saved: { queuedId: r.queuedId, remoteId: r.state === 'sent' ? r.id : null, needsPlace: !areaId } satisfies Saved } });
  };

  const words = <Textarea ref={box} aria-label="Your note" rows={5} maxLength={4000} value={text} placeholder="What was done? What changed?" onChange={(e) => { setText(e.target.value); setError(null); }} className="px-4 py-3 text-lg" />;
  const say = <VoiceField value={voice} onChange={(v) => { setVoice(v); setError(null); }} label={photoFirst ? 'Say what it is' : 'Say it'} quiet={!photoFirst} />;
  return (
    <form ref={form} className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div><Back to="/">Notes</Back><Title>New note</Title></div>
      {photoFirst ? <><PhotoPicker value={photos} />{say}{words}</> : <>{words}<PhotoPicker value={photos} />{say}</>}
      <AreaPicker site={site} value={areaId} onChange={setArea} />
      <div>
        <Label htmlFor="day" className="flex items-center gap-2 text-md"><CalendarDays aria-hidden className="size-icon-md" />Day</Label>
        <div className="mt-2 flex gap-2">
          {[[today, 'Today'], [addDays(today, -1), 'Yesterday']].map(([d, label]) => <Button key={d} variant={(day ?? today) === d ? 'primary' : 'secondary'} aria-pressed={(day ?? today) === d} size="lg" className="px-4" onClick={() => setDay(d!)}>{label}</Button>)}
          <DayInput id="day" size="lg" className="min-w-0 flex-1" value={day ?? today} onValueChange={setDay} />
        </div>
      </div>
      {can('note.crewOnly') ? <Switch label="Crew only" hint="Hide this from subcontractors." checked={crew} onCheckedChange={setCrew} /> : null}
      <PinButton value={pin} onChange={setPin} />
      {error ? <Banner tone="danger" data-form-error>{error}</Banner> : null}
      <ActionBar>
        <Button type="submit" size="tap" block className="text-lg" loading={busy} loadingLabel="Saving">{online ? 'Save note' : 'Save on this phone'}</Button>
      </ActionBar>
    </form>
  );
}
