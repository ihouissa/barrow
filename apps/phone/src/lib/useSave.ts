import { useToast } from '@barrow/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { friendlyError } from './messages';

/** Save something, say how it went, and refresh the lists it changes. */
export function useSave<V = void, R = unknown>(fn: (v: V) => Promise<R>, o: { done?: string; refresh: string[]; then?: (r: R, v: V) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      for (const k of o.refresh) void qc.invalidateQueries({ queryKey: [k] });
      if (o.done) toast({ title: o.done, tone: 'success', duration: 2500 });
      o.then?.(r, v);
    },
    onError: (e) => toast({ title: 'That was not saved', description: friendlyError(e), tone: 'danger' }),
  });
}
