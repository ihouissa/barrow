import { COMPANY_TYPES, COMPANY_TYPE_LABELS, ROLES, ROLE_LABELS, type CompanyType } from '@barrow/shared';
import { Button, Card, Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, Input, OptionSelect, Unsaved } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { Download, Plus, Trash2, UserPlus } from 'lucide-react';
import * as React from 'react';
import { api, downloadFile } from '../api/client';
import { useAction } from '../api/hooks';
import { Loaded, PageHeader } from '../components/common';

interface Company { id: string; slug: string; name: string; type: CompanyType; members: number; sites: number }
const post = (path: string, body: unknown, method = 'POST') => api(path, { method, body, noCompany: true });

/** For the person who runs this copy of Barrow. They add companies; they do not see inside them. */
export function PlatformPage() {
  const q = useQuery({ queryKey: ['companies-all'], queryFn: () => api<Company[]>('/v1/platform/companies', { noCompany: true }) });
  const [open, setOpen] = React.useState<{ what: 'new' | 'person' | 'delete'; c?: Company } | null>(null);
  const [f, setF] = React.useState({ name: '', slug: '', type: 'main_contractor', email: '', role: 'manager', confirm: '' });
  const show = (what: 'new' | 'person' | 'delete', c?: Company) => { setF({ name: '', slug: '', type: 'main_contractor', email: '', role: 'manager', confirm: '' }); setOpen({ what, c }); };
  const save = useAction(() => open!.what === 'new' ? post('/v1/platform/companies', { name: f.name, slug: f.slug, type: f.type }) : open!.what === 'person' ? post(`/v1/platform/companies/${open!.c!.id}/members`, { email: f.email, role: f.role }) : post(`/v1/platform/companies/${open!.c!.id}`, { confirmName: f.confirm }, 'DELETE'),
    { done: 'Done', refresh: ['companies-all'], then: () => setOpen(null) });
  const exp = useAction((c: Company) => downloadFile(`/v1/platform/companies/${c.id}/export`, `${c.slug}.zip`, { noCompany: true }), { done: 'Export saved' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  return (
    <>
      <PageHeader title="Companies" note="Add a company and its first site manager. They do the rest."><Button onClick={() => show('new')}><Plus aria-hidden className="size-icon-md" />Add a company</Button></PageHeader>
      <Loaded query={q} empty={{ when: (d) => !d.length, title: 'No companies yet' }}>
        {(list) => <ul className="flex flex-col gap-3">{list.map((c) => <li key={c.id}><Card className="flex flex-wrap items-center gap-3 p-3.5"><div className="min-w-52 flex-1"><h2 className="text-xl leading-tight font-semibold">{c.name}</h2><p className="text-fg-secondary">{COMPANY_TYPE_LABELS[c.type]}, {c.sites} {c.sites === 1 ? 'site' : 'sites'}, {c.members} people</p></div><Button variant="secondary" onClick={() => show('person', c)}><UserPlus aria-hidden className="size-icon-md" />Add a person</Button><Button variant="secondary" onClick={() => exp.mutate(c)}><Download aria-hidden className="size-icon-md" />Export</Button><Button variant="ghost" onClick={() => show('delete', c)}><Trash2 aria-hidden className="size-icon-md" />Delete</Button></Card></li>)}</ul>}
      </Loaded>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}><DialogContent><Unsaved when={!!(f.name || f.email)} /><form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {open?.what === 'new' ? <>
          <DialogHeader className="mb-0"><DialogTitle>Add a company</DialogTitle><DialogDescription>A builder or a subcontractor.</DialogDescription></DialogHeader>
          <Field label="Name" required><Input maxLength={120} value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value, slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) }))} /></Field><Field label="Short name" hint="Small letters, numbers and dashes. Used in file names."><Input value={f.slug} onChange={(e) => set('slug')(e.target.value)} /></Field><Field label="Kind"><OptionSelect value={f.type} onValueChange={set('type')} options={COMPANY_TYPES.map((t) => ({ value: t, label: COMPANY_TYPE_LABELS[t] }))} /></Field>
        </> : open?.what === 'person' ? <>
          <DialogHeader className="mb-0"><DialogTitle>Add a person to {open.c!.name}</DialogTitle><DialogDescription>They must have signed in to Barrow once.</DialogDescription></DialogHeader>
          <Field label="Email" required><Input type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} /></Field><Field label="Role"><OptionSelect value={f.role} onValueChange={set('role')} options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))} /></Field>
        </> : open ? <>
          <DialogHeader className="mb-0"><DialogTitle>Delete {open.c!.name}?</DialogTitle><DialogDescription>All its sites, notes, issues, news and photos go. Only the change log stays. Export it first. You cannot undo this.</DialogDescription></DialogHeader>
          <Field label={`Write "${open.c!.name}" to delete it`}><Input value={f.confirm} onChange={(e) => set('confirm')(e.target.value)} /></Field>
        </> : null}
        <DialogFooter className="mt-2"><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" loading={save.isPending} variant={open?.what === 'delete' ? 'danger' : 'primary'} disabled={open?.what === 'delete' && f.confirm !== open.c!.name}>{open?.what === 'delete' ? 'Delete for good' : 'Save'}</Button></DialogFooter>
      </form></DialogContent></Dialog>
    </>
  );
}
