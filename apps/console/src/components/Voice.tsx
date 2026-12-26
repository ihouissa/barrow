import type { Recording } from '@barrow/shared';
import { VoiceNote } from '@barrow/ui';
import { api, photoUrl } from '../api/client';
import { useAction } from '../api/hooks';

/** A recording with its words. Supervisors and managers may correct the words, never the sound. */
export function Voice({ recording, by, edit }: { recording: Recording; by: string; edit?: boolean }) {
  const refresh = ['notes', 'issues', 'issue'];
  const words = useAction((w: string) => api(`/v1/recordings/${recording.id}`, { method: 'PATCH', body: { words: w } }), { done: 'Words saved', refresh });
  const retry = useAction(() => api(`/v1/recordings/${recording.id}/retry`, { method: 'POST' }), { refresh });
  return <VoiceNote recording={recording} label={`Recording by ${by}`} link={photoUrl} renew={async () => photoUrl((await api<Recording>(`/v1/recordings/${recording.id}`)).url)} brief={!edit} onSave={edit ? (w) => words.mutateAsync(w) : undefined} onRetry={edit ? () => retry.mutateAsync() : undefined} />;
}
