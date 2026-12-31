import { ISSUE_KIND_LABELS, allWords, clock, dayLabel, dayOf, type ChatMessage, type ChatRoom, type Issue, type IssueKind } from '@barrow/shared';
import { Badge, Banner, Button, Card, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, IconButton, Input, OptionSelect, Textarea, Unsaved, cn, useChatScroll } from '@barrow/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Send, Trash2, TriangleAlert } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { api } from '../api/client';
import { useAction } from '../api/hooks';
import { Loaded, PageHeader } from '../components/common';
import { useCompany } from '../session';

const PAGE = 100;
const useRooms = () => { const { companyId } = useCompany(); return useQuery({ queryKey: ['rooms', companyId], queryFn: () => api<ChatRoom[]>('/v1/chat/rooms') }); };

export function ChatPage() {
  const { companyId, siteId, can } = useCompany();
  const rooms = useRooms();
  const [pick, setPick] = React.useState('');
  return (
    <>
      <PageHeader title="Site chat" note="One conversation for everybody working on the site, across companies." />
      <Loaded query={rooms} empty={{ when: (d) => !d.length, title: 'No chat yet', text: 'A site manager starts one and invites the other companies.', action: can('manager') ? <Button asChild><Link to="/company?tab=chats">Start a chat</Link></Button> : undefined }}>
        {(all) => {
          const list = [...all].sort((a, b) => Number(b.siteId === siteId) - Number(a.siteId === siteId));
          const room = list.find((r) => r.id === pick) ?? list[0]!;
          return (
            <div className={list.length > 1 ? 'grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]' : 'max-w-3xl'}>
              {list.length > 1 ? <ul className="flex flex-col gap-1">{list.map((r) => <li key={r.id}><button type="button" aria-pressed={r.id === room.id} onClick={() => setPick(r.id)} className={cn('w-full rounded-md p-3 text-left', r.id === room.id ? 'fam-chosen' : 'hover:bg-surface-inset')}><span className="block font-medium">{r.name}</span><span className="line-clamp-1 text-sm text-fg-secondary">{r.last ? `${r.last.authorName}: ${r.last.body}` : 'No messages yet'}</span></button></li>)}</ul> : null}
              <Room key={room.id} room={room} companyId={companyId} />
            </div>
          );
        }}
      </Loaded>
    </>
  );
}

function Room({ room, companyId }: { room: ChatRoom; companyId: string }) {
  const { me, can, timeZone, today } = useCompany();
  // Pages go back in time. One message more than a page tells if there are earlier ones.
  const q = useInfiniteQuery({
    queryKey: ['messages', room.id, companyId], initialPageParam: '',
    queryFn: async ({ pageParam }) => { const ms = await api<ChatMessage[]>(`/v1/chat/rooms/${room.id}/messages?limit=${PAGE + 1}${pageParam && `&before=${pageParam}`}`); return { items: ms.slice(-PAGE), more: ms.length > PAGE }; },
    getNextPageParam: (oldest) => (oldest.more ? oldest.items[0]!.id : undefined),
  });
  const ms = [...(q.data?.pages ?? [])].reverse().flatMap((p) => p.items);
  const [text, setText] = React.useState('');
  const say = useAction((body: string) => api(`/v1/chat/rooms/${room.id}/messages`, { method: 'POST', body: { body } }), { refresh: ['messages', 'rooms'], then: () => setText('') });
  const remove = useAction((id: string) => api(`/v1/chat/messages/${id}`, { method: 'DELETE' }), { done: 'Message removed', refresh: ['messages', 'rooms'] });
  const box = React.useRef<HTMLDivElement>(null);
  const list = React.useRef<HTMLOListElement>(null);
  useChatScroll(list, ms, me.user.id, box);
  const mayRemove = (m: ChatMessage) => !m.removed && (m.authorUserId === me.user.id || (can('manager') && (m.companyId === companyId || room.hostCompanyId === companyId)));
  return (
    <Card className="flex h-[calc(100dvh-16rem)] lg:h-[calc(100dvh-10rem)] min-h-96 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border p-4"><h2 className="mr-2 text-xl leading-tight font-semibold">{room.name}</h2>{room.companies.map((c) => <Badge key={c.companyId} tone={c.joined ? 'neutral' : 'warning'}>{c.name}{c.joined ? '' : ', not joined'}</Badge>)}</header>
      <div ref={box} className="flex flex-1 flex-col gap-2 overflow-y-auto p-4">
        {q.data ? null : <Loaded query={q}>{() => null}</Loaded>}
        {q.isFetchNextPageError ? <p role="status" className="text-center text-sm text-fg-secondary">Earlier messages did not load. Try again.</p> : null}
        {q.hasNextPage ? <Button variant="secondary" className="self-center" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Earlier messages</Button> : (q.data?.pages.length ?? 0) > 1 ? <p role="status" className="text-center text-sm text-fg-secondary">This is the start of the chat</p> : null}
        <ol ref={list} aria-label="Messages" className="flex flex-col gap-2 [overflow-anchor:none]">
          {ms.map((m, i) => {
            const day = dayOf(m.createdAt, timeZone);
            const mine = m.authorUserId === me.user.id;
            const d = m.data as { kind?: IssueKind; areaName?: string; text?: string; issueId?: string };
            return (
              <li key={m.id} className="flex flex-col">
                {i === 0 || dayOf(ms[i - 1]!.createdAt, timeZone) !== day ? <h3 className="py-2 text-center text-sm font-medium text-fg-secondary">{dayLabel(day, today)}</h3> : null}
                <div className={cn('group flex max-w-xl flex-col gap-1 rounded-lg px-4 py-2.5', mine ? 'self-end bg-brand text-brand-foreground' : 'self-start bg-surface-inset')}>
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm">{mine ? null : <><strong>{m.authorName}</strong><span className="text-fg-muted">{m.companyName}</span></>}<span className="ml-auto flex items-center"><time dateTime={m.createdAt} className={mine ? undefined : 'text-fg-muted'}>{clock(m.createdAt, timeZone)}</time>{mayRemove(m) ? <IconButton size="sm" label={`Remove message from ${m.authorName}`} className={cn('-my-3 -mr-3 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100', mine && 'text-current hover:bg-brand-hover')} onClick={() => remove.mutate(m.id)}><Trash2 aria-hidden className="size-icon-sm" /></IconButton> : null}</span></p>
                  {m.kind === 'issue' && !m.removed ? <div className="rounded-md bg-warning-tint p-3 text-sm text-warning-tint-fg"><p className="flex items-center gap-1.5 font-medium"><TriangleAlert aria-hidden className="size-icon-sm" />{d.kind ? ISSUE_KIND_LABELS[d.kind] : 'Issue'}{d.areaName ? `, ${d.areaName}` : ''}</p><p>{d.text}</p>{m.companyId === companyId && d.issueId ? <Link to={`/issues/${d.issueId}`} className="font-medium underline">Open the issue</Link> : null}</div> : null}
                  <p dir="auto" className={cn(m.removed ? 'italic' : 'whitespace-pre-wrap', m.removed && !mine && 'text-fg-muted')}>{m.removed ? 'Message removed' : m.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <form className="flex items-end gap-2 border-t border-border p-4" onSubmit={(e) => { e.preventDefault(); if (text.trim()) say.mutate(text.trim()); }}>
        <Textarea aria-label="Message" rows={1} maxLength={2000} placeholder="Message to everybody" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim() && !say.isPending) say.mutate(text.trim()); } }} className="field-sizing-content max-h-40 min-h-control-md resize-none" />
        <Button type="submit" disabled={!text.trim()} loading={say.isPending}><Send aria-hidden className="size-icon-md" />Send</Button>
      </form>
    </Card>
  );
}

export function ShareIssue({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const rooms = useRooms();
  const [room, setRoom] = React.useState('');
  const [note, setNote] = React.useState('');
  const chosen = room || (rooms.data?.find((r) => r.siteId === issue.siteId) ?? rooms.data?.[0])?.id || '';
  const others = rooms.data?.find((r) => r.id === chosen)?.companies.filter((c) => c.joined && c.companyId !== rooms.data!.find((r) => r.id === chosen)!.hostCompanyId).map((c) => c.name).join(' and ');
  const share = useAction(() => api(`/v1/chat/rooms/${chosen}/share-issue`, { method: 'POST', body: { issueId: issue.id, note } }), { done: 'Shared in chat', refresh: ['messages', 'rooms', 'issue'], then: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <Unsaved when={!!note.trim()} />
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (chosen) share.mutate(); }}>
        <DialogHeader className="mb-0"><DialogTitle>Share in chat</DialogTitle><DialogDescription>{others ? `${others} will see the kind, the place and these words.` : 'The other companies will see the kind, the place and these words.'} Not the photos or recordings, and not who reported it.</DialogDescription></DialogHeader>
        <p className="rounded-md bg-surface-inset p-3">{allWords(issue.text, issue.recordings.find((r) => r.stage === 'before')) || 'Voice recording'}</p>
        {rooms.data?.length === 0 ? <Banner tone="warning">There is no chat to share it in yet.</Banner> : <Field label="Chat"><OptionSelect value={chosen} onValueChange={setRoom} options={(rooms.data ?? []).map((r) => ({ value: r.id, label: r.name }))} /></Field>}
        <Field label="Message"><Input maxLength={500} placeholder="What do you need from them?" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" disabled={!chosen} loading={share.isPending}>Share</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>
  );
}
