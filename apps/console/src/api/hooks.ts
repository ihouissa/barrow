import { useToast } from '@barrow/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { messageOf } from './client';

/** Save something: say how it went, refresh the lists it changes. */
export function useAction<V = void, R = unknown>(fn: (v: V) => Promise<R>, o: { done?: string | ((r: R, v: V) => string); refresh?: string[]; then?: (r: R, v: V) => void } = {}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      if (o.done) toast({ title: typeof o.done === 'function' ? o.done(r, v) : o.done, tone: 'success' });
      for (const k of o.refresh ?? []) void qc.invalidateQueries({ queryKey: [k] });
      o.then?.(r, v);
    },
    onError: (e) => toast({ title: 'That did not work', description: messageOf(e), tone: 'danger' }),
  });
}
