import type { Recording } from '@barrow/shared';
import { VoiceNote } from '@barrow/ui';
import { api, fileLink } from '../lib/api';
import { useSave } from '../lib/useSave';

/** A recording from the server, wired to this app. */
export function NoteVoice({ recording, by, canEdit, brief }: { recording: Recording; by: string; canEdit?: boolean; brief?: boolean }) {
  const refresh = ['notes', 'note', 'issues', 'issue'];
  const words = useSave((w: string) => api.saveWords(recording.id, w), { done: 'Words saved', refresh });
  const retry = useSave(() => api.retryWords(recording.id), { refresh });
  return <VoiceNote recording={recording} label={`Recording by ${by}`} link={fileLink} renew={() => api.voiceLink(recording.id)} brief={brief} onSave={canEdit ? (w) => words.mutateAsync(w) : undefined} onRetry={canEdit ? () => retry.mutateAsync() : undefined} />;
}
