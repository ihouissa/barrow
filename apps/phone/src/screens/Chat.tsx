import { ISSUE_KIND_LABELS, clock, dayLabel, dayOf, type ChatMessage, type ChatRoom, type IssueKind } from '@barrow/shared';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Button, EmptyState, IconButton, OptionSelect, Textarea, cn, useChatScroll } from '@barrow/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MessagesSquare, Send, Trash2, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { Loaded } from '../components/bits';
import { api } from '../lib/api';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useSave } from '../lib/useSave';

const PAGE = 100;

export function Chat() {
  const { site } = useSite();
  const rooms = useQuery({ queryKey: ['rooms', site.companyId], queryFn: api.rooms });
  const [pick, setPick] = useState('');
  return (
    <Loaded query={rooms}>
      {(all) => {
        // On one of the builder's sites, only the chats of that site. A subcontractor's own company sees every chat it joined.
        const list = all.filter((r) => r.hostCompanyId !== site.companyId || r.siteId === site.id);
        const room = list.find((r) => r.id === pick) ?? list[0];
        if (!room) return <EmptyState icon={MessagesSquare} title="No chat on this site" description="A site manager starts a chat in the console and invites the other companies." />;
        return <>{list.length > 1 ? <OptionSelect aria-label="Chat" size="lg" className="mb-3" value={room.id} onValueChange={setPick} options={list.map((r) => ({ value: r.id, label: r.name }))} /> : null}<Room key={room.id} room={room} /></>;
      }}
    </Loaded>
  );
}

function Room({ room }: { room: ChatRoom }) {
  const { me, site } = useSite();
  const { timeZone, today } = useCompany();
  // Pages go back in time. One message more than a page tells if there are earlier ones.
  const q = useInfiniteQuery({
    queryKey: ['messages', room.id, site.companyId], initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => { const ms = await api.messages(room.id, { before: pageParam, limit: PAGE + 1 }); return { items: ms.slice(-PAGE), more: ms.length > PAGE }; },
    getNextPageParam: (oldest) => (oldest.more ? oldest.items[0]!.id : undefined),
  });
  const ms = [...(q.data?.pages ?? [])].reverse().flatMap((p) => p.items);
  const [text, setText] = useState('');
  const [removing, setRemoving] = useState<ChatMessage | null>(null);
  const say = useSave((t: string) => api.say(room.id, t), { refresh: ['messages', 'rooms'], then: () => setText('') });
  const unsay = useSave((id: string) => api.unsay(id), { done: 'Message removed', refresh: ['messages', 'rooms'] });
  const list = useRef<HTMLOListElement>(null);
  useChatScroll(list, ms, me.user.id);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div><h1 className="text-2xl leading-tight font-semibold">{room.name}</h1><p className="mt-1 text-sm text-fg-secondary">{room.companies.filter((c) => c.joined).map((c) => c.name).join(', ')}</p></div>
      <Loaded query={q}>
        {(d) => (
          <>
            {q.isFetchNextPageError ? <p role="status" className="text-center text-sm text-fg-secondary">Earlier messages did not load. Try again.</p> : null}
            {q.hasNextPage ? <Button variant="secondary" size="tap" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Earlier messages</Button> : d.pages.length > 1 ? <p role="status" className="text-center text-sm text-fg-secondary">This is the start of the chat</p> : null}
            <ol ref={list} aria-label="Messages" className="[overflow-anchor:none] flex flex-1 flex-col gap-2">
              {ms.map((m, i) => {
                const day = dayOf(m.createdAt, timeZone);
                const mine = m.authorUserId === me.user.id;
                const same = i > 0 && ms[i - 1]!.authorUserId === m.authorUserId && dayOf(ms[i - 1]!.createdAt, timeZone) === day;
                return (
                  <li key={m.id} className="flex flex-col">
                    {i === 0 || dayOf(ms[i - 1]!.createdAt, timeZone) !== day ? <h2 className="py-2 text-center text-sm font-medium text-fg-secondary">{dayLabel(day, today)}</h2> : null}
                    <div className={`flex max-w-[88%] flex-col gap-1 rounded-lg px-3.5 py-2.5 ${mine ? 'self-end bg-brand text-brand-foreground' : 'self-start bg-surface-inset'}`}>
                      {same || mine ? null : <p className="text-sm leading-tight"><span className="font-medium">{m.authorName}</span> <span className="text-fg-muted">{m.companyName}</span></p>}
                      {m.kind === 'issue' && !m.removed ? <SharedIssue m={m} /> : null}
                      <p dir="auto" className={cn(m.removed ? 'italic' : 'whitespace-pre-wrap', m.removed && !mine && 'text-fg-muted')}>{m.removed ? 'Message removed' : m.body}</p>
                      <p className={cn('flex items-center justify-end gap-1 text-xs', !mine && 'text-fg-muted')}><time dateTime={m.createdAt}>{clock(m.createdAt, timeZone)}</time>{mine && !m.removed ? <IconButton size="sm" label="Remove message" className="-my-2.5 -mr-2 text-current hover:bg-brand-hover" onClick={() => setRemoving(m)}><Trash2 aria-hidden className="size-icon-sm" /></IconButton> : null}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </Loaded>
      <form className="bottom-above-tabbar sticky z-sticky -mx-4 mt-auto -mb-4 flex items-end gap-2 bg-surface-page px-4 py-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) say.mutate(text.trim()); }}>
        <Textarea aria-label="Message" rows={1} maxLength={2000} placeholder="Message to everybody" value={text} onChange={(e) => setText(e.target.value)} className="field-sizing-content max-h-40 min-h-tap resize-none px-4 py-3.5" />
        <Button type="submit" size="tap" className="w-tap px-0" aria-label="Send message" loading={say.isPending} disabled={!text.trim()}>{say.isPending ? null : <Send aria-hidden className="size-icon-md" />}</Button>
      </form>
      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}><AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remove this message?</AlertDialogTitle><AlertDialogDescription>It goes away for all companies.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction variant="danger" onClick={() => unsay.mutate(removing!.id)}>Remove</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent></AlertDialog>
    </div>
  );
}

function SharedIssue({ m }: { m: ChatMessage }) {
  const d = m.data as { kind?: IssueKind; areaName?: string; text?: string };
  return (
    <div className="rounded-md bg-warning-tint p-3 text-warning-tint-fg">
      <p className="flex items-center gap-1.5 text-sm font-medium"><TriangleAlert aria-hidden className="size-icon-sm" />{d.kind ? ISSUE_KIND_LABELS[d.kind] : 'Issue'}{d.areaName ? `, ${d.areaName}` : ''}</p>
      <p className="text-sm">{d.text}</p>
    </div>
  );
}
