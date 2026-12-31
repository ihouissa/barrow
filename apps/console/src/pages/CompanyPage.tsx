import { AUDIT_ACTIONS, AUDIT_EVENTS, NEWS_KIND_LABELS, ROLE_LABELS, SITE_STATUSES, dateTime, type AuditAction, type ChatRoom, type NewsKind, type NewsTemplate, type Role, type Settings, type Site } from '@barrow/shared';
import {
  Badge, Banner, Button, Card, Checkbox, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, IconButton, Input, OptionSelect, Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
  Tabs, TabsContent, TabsList, TabsTrigger, Textarea, Unsaved,
} from '@barrow/ui';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Link2, PenLine, Plus, Trash2, X } from 'lucide-react';
import * as React from 'react';
import { useSearchParams } from 'react-router';
import { api, downloadFile } from '../api/client';
import { useAction } from '../api/hooks';
import { Filter, Loaded, PageHeader } from '../components/common';
import { useCompany } from '../session';

export function CompanyPage() {
  const { company } = useCompany();
  const [params, setParams] = useSearchParams();
  return (
    <>
      <PageHeader title={company.companyName} />
      <Tabs value={params.get('tab') ?? 'sites'} onValueChange={(tab) => setParams({ tab })}>
        <TabsList className="overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"><TabsTrigger value="sites">Sites</TabsTrigger><TabsTrigger value="chats">Chats</TabsTrigger><TabsTrigger value="templates">News templates</TabsTrigger><TabsTrigger value="settings">Settings</TabsTrigger><TabsTrigger value="log">Change log</TabsTrigger></TabsList>
        <TabsContent value="sites" className="mt-6"><Sites /></TabsContent><TabsContent value="chats" className="mt-6"><Chats /></TabsContent><TabsContent value="templates" className="mt-6"><Templates /></TabsContent>
        <TabsContent value="settings" className="mt-6"><SettingsTab /></TabsContent><TabsContent value="log" className="mt-6"><Log /></TabsContent>
      </Tabs>
    </>
  );
}

function Sites() {
  const { sites } = useCompany();
  const [edit, setEdit] = React.useState<Site | 'new' | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <Button className="self-start" onClick={() => setEdit('new')}><Plus aria-hidden className="size-icon-md" />Add a site</Button>
      <ul className="grid gap-4 lg:grid-cols-2">{sites.map((s) => <li key={s.id}><SiteCard s={s} onEdit={() => setEdit(s)} /></li>)}</ul>
      {edit ? <SiteDialog s={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}
function SiteCard({ s, onEdit }: { s: Site; onEdit: () => void }) {
  const [name, setName] = React.useState('');
  const add = useAction(() => api(`/v1/sites/${s.id}/areas`, { method: 'POST', body: { name } }), { refresh: ['me'], then: () => setName('') });
  const drop = useAction((id: string) => api(`/v1/areas/${id}`, { method: 'DELETE' }), { done: 'Place taken off the list. Old notes keep it.', refresh: ['me'] });
  return (
    <Card className="flex h-full flex-col gap-4 p-3.5">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl leading-tight font-semibold">{s.name}</h2><p className="text-fg-secondary">{s.address || 'No address yet'}</p></div><div className="flex items-center gap-2">{s.status === 'finished' ? <Badge>Finished</Badge> : null}<Button size="sm" variant="secondary" onClick={onEdit}><PenLine aria-hidden className="size-icon-sm" />Edit</Button></div></div>
      <div><h3 className="mb-2 text-sm font-medium text-fg-secondary">Places on this site</h3><ul className="flex flex-wrap gap-1.5">{s.areas.map((a) => <li key={a.id} className="flex h-control-sm items-center rounded-sm bg-surface-inset pl-3 text-sm font-medium">{a.name}<IconButton size="sm" label={`Take ${a.name} off the list`} onClick={() => drop.mutate(a.id)}><X aria-hidden className="size-icon-sm" /></IconButton></li>)}</ul></div>
      <form className="mt-auto flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}><Input aria-label={`New place on ${s.name}`} placeholder="Level 5, lift lobby" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" variant="secondary" disabled={!name.trim()} loading={add.isPending}>Add place</Button></form>
    </Card>
  );
}
function SiteDialog({ s, onClose }: { s: Site | null; onClose: () => void }) {
  const [f, setF] = React.useState({ name: s?.name ?? '', address: s?.address ?? '', status: s?.status ?? 'active' });
  const save = useAction(() => api(s ? `/v1/sites/${s.id}` : '/v1/sites', { method: s ? 'PUT' : 'POST', body: { ...f, lat: s?.lat ?? null, lng: s?.lng ?? null } }), { done: 'Site saved', refresh: ['me'], then: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><Unsaved when={f.name !== (s?.name ?? '') || f.address !== (s?.address ?? '')} /><form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (f.name.trim()) save.mutate(); }}>
      <DialogHeader className="mb-0"><DialogTitle>{s ? 'Edit site' : 'New site'}</DialogTitle><DialogDescription>People choose the site by this name when they ask to join.</DialogDescription></DialogHeader>
      <Field label="Name" required><Input maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Address"><Input maxLength={240} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      {s ? <Field label="State" hint="A finished site stays readable here. Nobody new can join it."><OptionSelect value={f.status} onValueChange={(v) => setF({ ...f, status: v as Site['status'] })} options={SITE_STATUSES.map((x) => ({ value: x, label: x === 'active' ? 'Work is going on' : 'Finished' }))} /></Field> : null}
      <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" disabled={f.name.trim().length < 2} loading={save.isPending}>Save</Button></DialogFooter>
    </form></DialogContent></Dialog>
  );
}

interface Invitation { roomId: string; name: string; siteName: string; hostName: string; joined: boolean; isHost: boolean }
function Chats() {
  const { companyId } = useCompany();
  const q = useQuery({ queryKey: ['invitations', companyId], queryFn: () => api<Invitation[]>('/v1/chat/invitations') });
  const rooms = useQuery({ queryKey: ['rooms', companyId], queryFn: () => api<ChatRoom[]>('/v1/chat/rooms') });
  const [making, setMaking] = React.useState(false);
  const join = useAction((v: { id: string; joined: boolean }) => api(`/v1/chat/rooms/${v.id}/joined`, { method: 'PUT', body: { joined: v.joined } }), { done: (_r, v) => (v.joined ? 'Your company joined' : 'Your company left. Nobody here can read it now.'), refresh: ['invitations', 'rooms'] });
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="max-w-prose text-fg-secondary">A chat belongs to one site and is shared with the companies you invite. It is the only place in Barrow where companies see each other's words. Your notes and issues stay yours.</p>
      <Button className="self-start" onClick={() => setMaking(true)}><Plus aria-hidden className="size-icon-md" />Start a chat</Button>
      <Loaded query={q} empty={{ when: (d) => !d.length, title: 'No chats yet' }}>
        {(list) => <ul className="flex flex-col gap-3">{list.map((r) => (
          <li key={r.roomId}><Card className="p-3.5">
            <Switch label={<span className="text-lg">{r.name}</span>} hint={`${r.siteName}, ${r.isHost ? 'started by you' : `invited by ${r.hostName}`}. ${r.joined ? 'Your people can read and write.' : 'Your company has not joined.'}`} checked={r.joined} onCheckedChange={(joined) => join.mutate({ id: r.roomId, joined })} />
            <p className="flex flex-wrap gap-1.5">{rooms.data?.find((x) => x.id === r.roomId)?.companies.map((c) => <Badge key={c.companyId} tone={c.joined ? 'success' : 'warning'}>{c.name}{c.joined ? '' : ', not joined yet'}</Badge>)}</p>
          </Card></li>
        ))}</ul>}
      </Loaded>
      {making ? <NewChat onClose={() => setMaking(false)} /> : null}
    </div>
  );
}
function NewChat({ onClose }: { onClose: () => void }) {
  const { sites, siteId } = useCompany();
  const companies = useQuery({ queryKey: ['companies'], queryFn: () => api<{ id: string; name: string }[]>('/v1/companies') });
  const [site, setSite] = React.useState(siteId ?? '');
  const [name, setName] = React.useState('');
  const [ids, setIds] = React.useState<string[]>([]);
  const save = useAction(() => api('/v1/chat/rooms', { method: 'POST', body: { siteId: site, name, companyIds: ids } }), { done: 'Chat started. The others can join now.', refresh: ['invitations', 'rooms'], then: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><Unsaved when={!!name.trim()} /><form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader className="mb-0"><DialogTitle>Start a chat</DialogTitle><DialogDescription>Each company sees nothing until its own manager joins.</DialogDescription></DialogHeader>
      <Field label="Site"><OptionSelect value={site} placeholder="Choose a site" onValueChange={setSite} options={sites.filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: s.name }))} /></Field>
      <Field label="Name"><Input maxLength={120} placeholder="All trades" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <fieldset><legend className="mb-1 text-sm font-medium">Invite</legend>{companies.data?.map((c) => <Checkbox key={c.id} label={c.name} checked={ids.includes(c.id)} onCheckedChange={(on) => setIds((x) => (on ? [...x, c.id] : x.filter((y) => y !== c.id)))} />)}</fieldset>
      <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" disabled={!site || name.trim().length < 2 || !ids.length} loading={save.isPending}>Start</Button></DialogFooter>
    </form></DialogContent></Dialog>
  );
}

function Templates() {
  const { companyId } = useCompany();
  const q = useQuery({ queryKey: ['templates', companyId], queryFn: () => api<NewsTemplate[]>('/v1/news-templates') });
  const [edit, setEdit] = React.useState<NewsTemplate | 'new' | null>(null);
  const drop = useAction((id: string) => api(`/v1/news-templates/${id}`, { method: 'DELETE' }), { done: 'Template removed', refresh: ['templates'] });
  return (
    <div className="flex flex-col gap-4">
      <Button className="self-start" onClick={() => setEdit('new')}><Plus aria-hidden className="size-icon-md" />New template</Button>
      <Loaded query={q} empty={{ when: (d) => !d.length, title: 'No templates yet', text: 'Save the news you send again and again.' }}>
        {(list) => <ul className="grid gap-4 md:grid-cols-2">{list.map((t) => <li key={t.id}><Card className="flex h-full flex-col gap-2 p-3.5"><p className="flex flex-wrap items-center gap-2"><strong className="text-lg">{t.name}</strong><Badge>{NEWS_KIND_LABELS[t.kind]}</Badge>{t.urgent ? <Badge tone="urgent">Urgent</Badge> : null}</p><p className="font-medium">{t.title}</p><p className="whitespace-pre-wrap text-fg-secondary">{t.body}</p><div className="mt-auto flex gap-2 pt-2"><Button size="sm" variant="secondary" onClick={() => setEdit(t)}><PenLine aria-hidden className="size-icon-sm" />Edit</Button><Button size="sm" variant="ghost" onClick={() => drop.mutate(t.id)}><Trash2 aria-hidden className="size-icon-sm" />Remove</Button></div></Card></li>)}</ul>}
      </Loaded>
      {edit ? <TemplateDialog t={edit === 'new' ? null : edit} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}
function TemplateDialog({ t, onClose }: { t: NewsTemplate | null; onClose: () => void }) {
  const [f, setF] = React.useState({ name: t?.name ?? '', kind: t?.kind ?? ('general' as NewsKind), title: t?.title ?? '', body: t?.body ?? '', urgent: t?.urgent ?? false });
  const save = useAction(() => api(t ? `/v1/news-templates/${t.id}` : '/v1/news-templates', { method: t ? 'PUT' : 'POST', body: f }), { done: 'Template saved', refresh: ['templates'], then: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><Unsaved when={f.name !== (t?.name ?? '') || f.title !== (t?.title ?? '') || f.body !== (t?.body ?? '')} /><form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <DialogHeader className="mb-0"><DialogTitle>{t ? 'Edit template' : 'New template'}</DialogTitle><DialogDescription>Supervisors start from this and fill in the rest.</DialogDescription></DialogHeader>
      <Field label="Template name" required><Input maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="About"><OptionSelect value={f.kind} onValueChange={(v) => setF({ ...f, kind: v as NewsKind })} options={Object.entries(NEWS_KIND_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
      <Field label="Headline" required><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field><Field label="Words" required><Textarea rows={4} maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
      <Switch label="Urgent" checked={f.urgent} onCheckedChange={(urgent) => setF({ ...f, urgent })} />
      <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" disabled={!f.name.trim() || !f.title.trim() || !f.body.trim()} loading={save.isPending}>Save</Button></DialogFooter>
    </form></DialogContent></Dialog>
  );
}

function SettingsTab() {
  const { companyId } = useCompany();
  const q = useQuery({ queryKey: ['settings', companyId], queryFn: () => api<Settings>('/v1/admin/settings') });
  return <Loaded query={q}>{(s) => <SettingsForm key={companyId} initial={s} />}</Loaded>;
}
function SettingsForm({ initial }: { initial: Settings }) {
  const qc = useQueryClient();
  const [s, setS] = React.useState(initial);
  const save = useAction(() => api('/v1/admin/settings', { method: 'PUT', body: { ...s, siteContact: s.siteContact || null } }), { done: 'Settings saved', refresh: ['settings', 'news-policy'], then: () => void qc.invalidateQueries({ queryKey: ['public-settings'] }) });
  const zones = React.useMemo(() => [...new Set([initial.timeZone, ...Intl.supportedValuesOf('timeZone')])].map((z) => ({ value: z, label: z.replace(/_/g, ' ') })), [initial.timeZone]);
  return (
    <form className="flex max-w-xl flex-col gap-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Card className="px-3.5 py-2"><Switch label="A site manager checks news first" hint="News from supervisors waits until a manager approves it." checked={s.newsApproval === 'requires_approval'} onCheckedChange={(on) => setS({ ...s, newsApproval: on ? 'requires_approval' : 'none' })} /></Card>
      <Field label="Who to call" hint="Name and number. Everybody sees it in the phone app."><Input maxLength={300} value={s.siteContact ?? ''} onChange={(e) => setS({ ...s, siteContact: e.target.value })} /></Field>
      <Field label="Emergency number" hint="The red button when somebody reports an issue."><Input inputMode="tel" maxLength={20} value={s.emergencyNumber} onChange={(e) => setS({ ...s, emergencyNumber: e.target.value })} className="max-w-40" /></Field>
      <Field label="Time zone"><OptionSelect value={s.timeZone} onValueChange={(timeZone) => setS({ ...s, timeZone })} options={zones} /></Field>
      <Button type="submit" size="lg" className="self-start" loading={save.isPending}>Save settings</Button>
    </form>
  );
}

interface Row { seq: number; action: string; actorName: string | null; actorRole: string | null; metadata: Record<string, any>; createdAt: string }
const PAGE = 50;
/** A few words from the details that people understand. */
function detail(m: Row['metadata']) {
  const change = m.from && m.to && typeof m.to === 'object' ? (m.from.role !== m.to.role ? `${ROLE_LABELS[m.from.role as Role]} to ${ROLE_LABELS[m.to.role as Role]}` : m.to.status === 'suspended' ? 'access stopped' : 'access given back') : null;
  return [m.person ?? m.ownerName ?? m.name, change, m.site ?? m.room, m.added, m.removed, m.addedTo && `added to ${m.addedTo}`, m.removedFrom && `taken off ${m.removedFrom}`, m.role && ROLE_LABELS[m.role as Role], m.sentTo !== undefined && `to ${m.sentTo} people`].filter(Boolean).join(', ');
}
function Log() {
  const { companyId, timeZone } = useCompany();
  const [action, setAction] = React.useState('');
  const [page, setPage] = React.useState(0);
  const q = useQuery({ queryKey: ['log', companyId, action, page], queryFn: () => api<Row[]>('/v1/admin/audit', { query: { action, limit: PAGE, offset: page * PAGE } }), placeholderData: keepPreviousData });
  const check = useAction(() => api<{ ok: boolean; rowsChecked: number; brokenAtSeq: number | null }>('/v1/admin/audit/verify'));
  const csv = useAction(() => downloadFile('/v1/admin/audit.csv', 'barrow-change-log.csv', { query: { action } }), { refresh: ['log'] });
  const all = useAction(() => downloadFile('/v1/admin/export', 'barrow-export.zip'), { done: 'Export saved', refresh: ['log'] });
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-prose text-fg-secondary">Every change, with who and when. Nobody can edit or delete a line, not even Barrow. Each line is locked to the one before it, so you can check that nothing is missing.</p>
      <div className="flex flex-wrap gap-2">
        <Filter label="What" allLabel="Everything" value={action} onValueChange={(v) => { setAction(v); setPage(0); }} options={AUDIT_ACTIONS.map((a) => ({ value: a, label: AUDIT_EVENTS[a] }))} />
        <Button variant="secondary" loading={check.isPending} onClick={() => check.mutate()}><Link2 aria-hidden className="size-icon-md" />Check the log</Button><Button variant="secondary" loading={csv.isPending} onClick={() => csv.mutate()}><Download aria-hidden className="size-icon-md" />Spreadsheet</Button><Button variant="secondary" loading={all.isPending} onClick={() => all.mutate()}><Download aria-hidden className="size-icon-md" />All company data (zip)</Button>
      </div>
      {check.data ? <Banner tone={check.data.ok ? 'success' : 'danger'} title={check.data.ok ? `All ${check.data.rowsChecked} lines are in place` : `The log is broken at line ${check.data.brokenAtSeq}`} /> : null}
      <Loaded query={q} empty={{ when: (d) => !d.length, title: 'Nothing here' }}>
        {(rows) => (
          <>
            <Table><TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>What</TableHead><TableHead>Details</TableHead></TableRow></TableHeader><TableBody>{rows.map((r) => <TableRow key={r.seq}><TableCell className="whitespace-nowrap">{dateTime(r.createdAt, timeZone)}</TableCell><TableCell><strong>{r.actorName ?? 'Barrow'}</strong>{r.actorRole ? <span className="block text-fg-muted">{ROLE_LABELS[r.actorRole as Role] ?? 'Platform admin'}</span> : null}</TableCell><TableCell>{AUDIT_EVENTS[r.action as AuditAction] ?? r.action}</TableCell><TableCell className="text-fg-secondary">{detail(r.metadata)}</TableCell></TableRow>)}</TableBody></Table>
            <div className="flex justify-between"><Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Newer</Button><Button variant="secondary" disabled={rows.length < PAGE} onClick={() => setPage(page + 1)}>Older</Button></div>
          </>
        )}
      </Loaded>
    </div>
  );
}
