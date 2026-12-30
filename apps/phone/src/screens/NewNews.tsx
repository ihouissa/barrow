import { NEWS_KINDS, NEWS_KIND_LABELS, onSite, type NewsKind } from '@barrow/shared';
import { ActionBar, Banner, Button, ChoiceTile, ChoiceTiles, DayInput, Field, Input, OptionSelect, Switch, Textarea, useFormErrors } from '@barrow/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Back, Title } from '../components/bits';
import { api } from '../lib/api';
import { NEWS_ICONS } from '../lib/labels';
import { useSite } from '../lib/session';
import { useCompany } from '../lib/useCompany';
import { useSave } from '../lib/useSave';

export function NewNews() {
  const { site, can } = useSite();
  const { today, timeZone } = useCompany();
  const nav = useNavigate();
  const allowed = can('news.send');
  const templates = useQuery({ queryKey: ['templates', site.companyId], queryFn: api.newsTemplates, enabled: allowed });
  const policy = useQuery({ queryKey: ['news-policy', site.companyId], queryFn: api.newsPolicy, enabled: allowed });
  const [f, setF] = useState({ template: '', kind: 'general' as NewsKind, title: '', body: '', urgent: false, day: '', time: '', subs: true });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const { form, showError } = useFormErrors();
  const [tried, setTried] = useState(false);
  // News keeps one moment, not a day by itself. Without a time the chosen day would be lost.
  const needsTime = !!f.day && f.day !== today && !f.time;
  const waits = policy.data?.newsApproval === 'requires_approval';
  const send = useSave(() => api.sendNews({ siteId: site.id, kind: f.kind, urgent: f.urgent, title: f.title, body: f.body, happensAt: f.time ? onSite(f.day || today, f.time, timeZone).toISOString() : null, includeSubcontractors: f.subs }),
    { done: waits ? 'Waiting for the site manager' : 'News sent', refresh: ['news', 'news-stats'], then: () => nav('/news', { replace: true }) });
  if (!allowed) return <Navigate to="/news" replace />;
  return (
    <form ref={form} noValidate className="flex flex-1 flex-col gap-4" onSubmit={(e) => { e.preventDefault(); setTried(true); if (f.title.trim() && f.body.trim() && !needsTime) send.mutate(); else showError(); }}>
      <div><Back to="/news">Site news</Back><Title>Send news</Title></div>
      {templates.data?.length ? <Field label="Start from"><OptionSelect size="lg" value={f.template} allLabel="Empty page" onValueChange={(id) => { const t = templates.data.find((x) => x.id === id); setF((x) => ({ ...x, template: id, ...(t ? { kind: t.kind, title: t.title, body: t.body, urgent: t.urgent } : {}) })); }} options={templates.data.map((t) => ({ value: t.id, label: t.name }))} /></Field> : null}
      <ChoiceTiles aria-label="What is it about?" value={f.kind} onValueChange={(v) => v && set('kind', v as NewsKind)}>{NEWS_KINDS.map((k) => <ChoiceTile key={k} value={k} icon={NEWS_ICONS[k]} label={NEWS_KIND_LABELS[k]} />)}</ChoiceTiles>
      <Field label="Headline" error={tried && !f.title.trim() ? 'Write a headline.' : undefined}><Input size="lg" maxLength={120} value={f.title} onChange={(e) => set('title', e.target.value)} /></Field>
      <Field label="What do people need to know?" error={tried && !f.body.trim() ? 'Write a few words.' : undefined}><Textarea rows={4} maxLength={2000} value={f.body} onChange={(e) => set('body', e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Day"><DayInput size="lg" value={f.day || today} onValueChange={(v) => set('day', v)} /></Field><Field label="Time, if it has one" error={tried && needsTime ? 'Add a time, or people will not see the day. For a whole day, use the time it starts.' : undefined}><Input size="lg" type="time" value={f.time} onChange={(e) => set('time', e.target.value)} /></Field></div>
      <div><Switch label="Urgent" hint="Goes to everybody, also by email." checked={f.urgent} onCheckedChange={(v) => set('urgent', v)} /><Switch label="Include subcontractors" checked={f.subs} onCheckedChange={(v) => set('subs', v)} /></div>
      {waits ? <Banner tone="info">The site manager checks news before it goes out.</Banner> : null}
      <ActionBar><Button type="submit" size="tap" block variant={f.urgent ? 'danger' : 'primary'} className="text-lg" loading={send.isPending}>{waits ? 'Send for approval' : f.urgent ? 'Send urgent news' : 'Send news'}</Button></ActionBar>
    </form>
  );
}
