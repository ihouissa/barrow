import { joinRequestBody } from '@barrow/shared';
import { Banner, BarrowLogo, Button, Card, Field, Input, OptionSelect, PhoneHeader, PhoneShell, useFormErrors } from '@barrow/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Back } from '../components/bits';
import { api } from '../lib/api';
import { friendlyError } from '../lib/messages';
import { useSession } from '../lib/session';
import { validateJoin, type JoinForm } from '../lib/validation';

/** Ask to join a site. `first`: the person has no site yet, so this is all they can do. */
export function Join({ first }: { first?: boolean }) {
  const { me, refresh, signOut } = useSession();
  const nav = useNavigate();
  const sites = useQuery({ queryKey: ['public-sites'], queryFn: api.publicSites });
  const [form, setForm] = useState<JoinForm>({ siteId: '', fullName: me?.user.displayName ?? '', employer: '', trade: '', phone: '' });
  const { form: formRef, showError } = useFormErrors();
  // Errors follow the fields, but only after the first try, so nobody sees red while still typing.
  const [tried, setTried] = useState(false);
  const errors = tried ? validateJoin(form) : {};
  const set = (k: keyof JoinForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const join = useMutation({ mutationFn: () => api.join(joinRequestBody.parse(form)), onSuccess: async () => { setForm((f) => ({ ...f, siteId: '' })); setTried(false); await refresh(); if (!first) nav('/me'); } });
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (!Object.keys(validateJoin(form)).length) join.mutate(); else showError(); };

  const waiting = me?.requests.filter((r) => r.status === 'pending') ?? [];
  const no = me?.requests.filter((r) => r.status === 'rejected') ?? [];
  const taken = new Set([...waiting.map((r) => r.siteId), ...(me?.memberships ?? []).flatMap((m) => m.sites.map((s) => s.id))]);
  const text = (k: 'fullName' | 'employer' | 'trade' | 'phone', label: string, o: { hint?: string; auto?: string; tel?: boolean } = {}) => (
    <Field label={label} hint={o.hint} error={errors[k]}><Input size="lg" autoComplete={o.auto} type={o.tel ? 'tel' : 'text'} value={form[k]} onChange={(e) => set(k)(e.target.value)} /></Field>
  );
  return (
    <PhoneShell className="mx-auto max-w-md" header={<PhoneHeader><BarrowLogo size="md" /></PhoneHeader>}>
      <div className="flex flex-col gap-4">
        {first ? null : <Back to="/me">Me</Back>}
        {waiting.map((r) => (
          <Card key={r.siteId} role="status" className="flex items-start gap-3 border-0 bg-brand-tint p-4"><Clock aria-hidden className="mt-1 size-icon-lg shrink-0" /><div><h2 className="text-xl leading-tight font-semibold">Waiting for {r.siteName}</h2><p>The site manager has your request. This opens by itself when they say yes.</p></div></Card>
        ))}
        <div><h1 className="text-2xl leading-tight font-semibold">{waiting.length ? 'Join another site' : 'Which site are you on?'}</h1><p className="mt-1 text-fg-secondary">The site manager checks your details and lets you in.</p></div>
        {no.map((r) => <Banner key={r.siteId} tone="warning" title={`${r.siteName} said no`}>Talk to the site manager, then ask again.</Banner>)}
        <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Site" error={errors.siteId}><OptionSelect size="lg" value={form.siteId} onValueChange={set('siteId')} placeholder={sites.isPending ? 'Loading' : 'Choose your site'} options={(sites.data ?? []).filter((s) => !taken.has(s.siteId)).map((s) => ({ value: s.siteId, label: `${s.siteName}, ${s.companyName}` }))} /></Field>
          {text('fullName', 'Your name', { auto: 'name' })}
          {text('employer', 'Who do you work for?', { auto: 'organization' })}
          {text('trade', 'Your trade or job', { hint: 'For example: carpenter, crane operator.' })}
          {text('phone', 'Phone number', { auto: 'tel', tel: true })}
          {join.isError ? <Banner tone="danger" title="That was not sent">{friendlyError(join.error)}</Banner> : null}
          <Button type="submit" size="tap" block loading={join.isPending} loadingLabel="Sending">Ask to join</Button>
        </form>
        {first ? <Button variant="ghost" size="tap" onClick={() => void signOut()}>Sign out</Button> : null}
      </div>
    </PhoneShell>
  );
}
