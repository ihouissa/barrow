import { ROLES, ROLE_LABELS, timeAgo, type Role } from '@barrow/shared';
import { Badge, Button, Card, Checkbox, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, OptionSelect, StatusChip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import * as React from 'react';
import { api } from '../api/client';
import { useAction } from '../api/hooks';
import { Loaded, PageHeader } from '../components/common';
import { useCompany } from '../session';

interface Person { userId: string; name: string; email: string | null; employer: string | null; trade: string | null; phone: string | null }
interface Request extends Person { siteId: string; siteName: string; requestedAt: string; currentRole: Role | null }
interface Member extends Person { membershipId: string; role: Role; status: 'active' | 'suspended'; siteIds: string[] }
const roleOptions = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

export function PeoplePage() {
  const { companyId, sites, siteId, me } = useCompany();
  const requests = useQuery({ queryKey: ['requests', companyId], queryFn: () => api<Request[]>('/v1/admin/join-requests') });
  const people = useQuery({ queryKey: ['people', companyId], queryFn: () => api<Member[]>('/v1/admin/members') });
  const [find, setFind] = React.useState('');
  const [editing, setEditing] = React.useState<string | null>(null);
  const patch = useAction((v: { id: string; role?: string; status?: string }) => api(`/v1/admin/members/${v.id}`, { method: 'PATCH', body: { role: v.role, status: v.status } }), { done: 'Saved', refresh: ['people'] });
  return (
    <>
      <PageHeader title="People" note="Who may enter your sites, and what they may do." />
      {requests.data?.length ? <section className="mb-7 flex flex-col gap-3"><h2 className="text-xl font-semibold">Waiting for your answer</h2><ul className="grid gap-3 lg:grid-cols-2">{requests.data.map((r) => <li key={`${r.siteId}${r.userId}`}><RequestCard r={r} /></li>)}</ul></section> : null}
      <Loaded query={people}>
        {(all) => {
          const words = find.trim().toLowerCase();
          const list = all.filter((p) => (!siteId || p.role === 'manager' || p.siteIds.includes(siteId)) && (!words || [p.name, p.employer, p.trade].some((x) => x?.toLowerCase().includes(words))));
          return (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">{siteId ? 'On this site' : 'In the company'} ({list.length})</h2><Input type="search" aria-label="Find a person" placeholder="Name, company or trade" value={find} onChange={(e) => setFind(e.target.value)} className="sm:max-w-xs" /></div>
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Works for</TableHead><TableHead>Phone</TableHead><TableHead>Sites</TableHead><TableHead>Role</TableHead><TableHead>Access</TableHead></TableRow></TableHeader>
                <TableBody>
                  {list.map((p) => {
                    const self = p.userId === me.user.id;
                    return (
                      <TableRow key={p.userId}>
                        <TableCell><strong className="block">{p.name}{self ? ' (you)' : ''}</strong><span className="text-fg-muted">{p.trade}</span></TableCell>
                        <TableCell>{p.employer ?? '-'}</TableCell>
                        <TableCell className="whitespace-nowrap">{p.phone ? <a className="font-medium text-link" href={`tel:${p.phone.replace(/\s/g, '')}`}>{p.phone}</a> : '-'}</TableCell>
                        <TableCell>{p.role === 'manager' ? 'All sites' : <Button size="sm" variant="secondary" onClick={() => setEditing(p.userId)}>{p.siteIds.length === 1 ? (sites.find((s) => s.id === p.siteIds[0])?.name ?? '1 site') : `${p.siteIds.length} sites`}</Button>}</TableCell>
                        <TableCell className="min-w-44"><OptionSelect aria-label={`Role of ${p.name}`} disabled={self || p.status !== 'active'} value={p.role} onValueChange={(role) => patch.mutate({ id: p.membershipId, role })} options={roleOptions} /></TableCell>
                        <TableCell className="whitespace-nowrap">{self ? <StatusChip status="active" /> : p.status === 'active' ? <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: p.membershipId, status: 'suspended' })}>Stop access</Button> : <span className="flex items-center gap-2"><StatusChip status="suspended" /><Button size="sm" variant="secondary" onClick={() => patch.mutate({ id: p.membershipId, status: 'active' })}>Give back</Button></span>}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {editing ? <SitesDialog person={all.find((p) => p.userId === editing)!} onClose={() => setEditing(null)} /> : null}
            </section>
          );
        }}
      </Loaded>
    </>
  );
}

function RequestCard({ r }: { r: Request }) {
  const [role, setRole] = React.useState<string>('worker');
  const refresh = ['requests', 'people'];
  const url = `/v1/admin/join-requests/${r.siteId}/${r.userId}`;
  const yes = useAction(() => api(`${url}/approve`, { method: 'POST', body: { role } }), { done: `${r.name} can enter ${r.siteName}`, refresh });
  const no = useAction(() => api(`${url}/reject`, { method: 'POST' }), { done: `${r.name} was turned down`, refresh });
  return (
    <Card className="flex flex-col gap-3 p-3.5">
      <div><h3 className="text-xl leading-tight font-semibold">{r.name}</h3><p>{r.trade}, {r.employer}</p><p className="text-fg-secondary">{r.phone}. {r.email}</p></div>
      <p>Wants to join <strong>{r.siteName}</strong>, {timeAgo(r.requestedAt)}.</p>
      <div className="mt-auto flex flex-wrap items-center gap-2">{r.currentRole ? <Badge>{ROLE_LABELS[r.currentRole]}</Badge> : <div className="min-w-44 flex-1"><OptionSelect aria-label={`Role for ${r.name}`} value={role} onValueChange={setRole} options={roleOptions} /></div>}<Button loading={yes.isPending} onClick={() => yes.mutate()}><Check aria-hidden className="size-icon-md" />Let in</Button><Button variant="secondary" loading={no.isPending} onClick={() => no.mutate()}><X aria-hidden className="size-icon-md" />No</Button></div>
    </Card>
  );
}

function SitesDialog({ person, onClose }: { person: Member; onClose: () => void }) {
  const { sites } = useCompany();
  const change = useAction((v: { siteId: string; on: boolean }) => api(`/v1/sites/${v.siteId}/people/${person.userId}`, { method: v.on ? 'PUT' : 'DELETE' }), { refresh: ['people', 'site-people'] });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <DialogHeader><DialogTitle>Sites for {person.name}</DialogTitle><DialogDescription>Changes work at once.</DialogDescription></DialogHeader>
      <div className="flex flex-col">{sites.map((s) => <Checkbox key={s.id} label={s.name} checked={person.siteIds.includes(s.id)} disabled={change.isPending} onCheckedChange={(on) => change.mutate({ siteId: s.id, on: on === true })} />)}</div>
    </DialogContent></Dialog>
  );
}
