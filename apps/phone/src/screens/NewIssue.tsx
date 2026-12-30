import { ISSUE_KINDS, ISSUE_KIND_LABELS, createIssueBody, type Priority } from '@barrow/shared';
import { ActionBar, Banner, Button, ChoiceTile, ChoiceTiles, EmergencyCall, Field, Textarea, useFormErrors, useToast } from '@barrow/ui';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AreaPicker, Back, PinButton, Title, type Pin } from '../components/bits';
import { PhotoPicker, usePhotos } from '../components/PhotoPicker';
import { VoiceField } from '../components/Recorder';
import type { Voice } from '../lib/db';
import { dropDraft } from '../lib/recorder';
import { ISSUE_ICONS } from '../lib/labels';
import { useOnline } from '../lib/online';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useSend } from '../lib/useSend';
import { PriorityPicker } from './NoteDetail';

export function NewIssue() {
  const { site } = useSite();
  const { emergencyNumber } = useCompany();
  const online = useOnline();
  const nav = useNavigate();
  const { toast } = useToast();
  const { send, busy } = useSend();
  const photos = usePhotos();
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<Voice | null>(null);
  const [priority, setPriority] = useState<Priority>('normal');
  const [areaId, setArea] = useState('');
  const [pin, setPin] = useState<Pin | null>(null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { form, showError } = useFormErrors();
  const meta = useRef({ idempotencyKey: crypto.randomUUID(), clientCreatedAt: new Date().toISOString() });

  const said = !!text.trim() || !!voice;
  const save = async () => {
    setTried(true);
    if (!kind || !said) return showError();
    const body = createIssueBody.parse({ ...meta.current, siteId: site.id, areaId: areaId || null, kind, priority, text, hasVoice: !!voice, lat: pin?.lat ?? null, lng: pin?.lng ?? null });
    const r = await send({ kind: 'issue', body }, await photos.read(), voice ?? undefined);
    if (voice) await dropDraft(voice.clientRecordingId);
    if (r.state === 'failed') { setError(r.error); return showError(); }
    toast(r.state === 'sent' ? { title: 'Reported. The supervisor has it.', tone: 'success' } : { title: 'Saved on this phone', description: 'It goes out when the signal is back.', tone: 'warning' });
    nav('/issues', { replace: true });
  };
  return (
    <form ref={form} noValidate className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div><Back to="/issues">Issues</Back><Title>What is wrong?</Title></div>
      <EmergencyCall number={emergencyNumber} />
      <div>
        <ChoiceTiles aria-label="What is it?" aria-invalid={tried && !kind ? true : undefined} aria-describedby={tried && !kind ? 'kind-error' : undefined} value={kind} onValueChange={(v) => v && setKind(v)}>{ISSUE_KINDS.map((k) => <ChoiceTile key={k} value={k} icon={ISSUE_ICONS[k]} label={ISSUE_KIND_LABELS[k]} />)}</ChoiceTiles>
        {tried && !kind ? <p id="kind-error" role="alert" className="mt-2 font-medium text-danger-tint-fg">Choose what it is.</p> : null}
      </div>
      <div className="flex flex-col gap-3">
        <VoiceField value={voice} onChange={setVoice} label="Say what you saw" />
      <Field label={voice ? 'Anything to add?' : 'Or write it'} error={tried && !said ? 'Say it or write a few words.' : undefined}><Textarea rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className="px-4 py-3 text-lg" /></Field>
      </div>
      <PhotoPicker value={photos} />
      <PriorityPicker value={priority} onChange={setPriority} />
      <AreaPicker site={site} value={areaId} onChange={setArea} />
      <PinButton value={pin} onChange={setPin} />
      {error ? <Banner tone="danger" data-form-error>{error}</Banner> : null}
      <ActionBar><Button type="submit" size="tap" block className="text-lg" loading={busy} loadingLabel="Sending">{online ? 'Report it' : 'Save on this phone'}</Button></ActionBar>
    </form>
  );
}
