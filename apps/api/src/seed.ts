import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { dayOf, onSite, type PhotoStage, type Role } from '@barrow/shared';
import { createDb, type Trx } from './db.js';
import { CHAT, ISSUES, NEWS, NOTES, SITES, TEMPLATES, VOICE_NOTES, type SeedIssue } from './seed-stories.js';
import { normaliseAudio } from './services/audio.js';
import { stripAndNormalise } from './services/images.js';
import type { Storage } from './services/storage.js';

const infra = join(dirname(fileURLToPath(import.meta.url)), '../../../infra/seed');
export const seedData = JSON.parse(readFileSync(join(infra, 'people.json'), 'utf8')) as {
  password: string;
  companies: { id: string; slug: string; name: string; type: string }[];
  users: { id: string; email: string; name: string; employer?: string; trade?: string; phone?: string; platformAdmin?: boolean; memberships: { company: string; role: Role | 'pending'; sites: string[] }[] }[];
};
const TZ = 'Pacific/Auckland';

const today = () => dayOf(Date.now(), TZ);
/** Working day number `back` before today (0 = today, whatever day it is). */
function workDay(back: number): string {
  const d = new Date(`${today()}T12:00:00Z`);
  while (back > 0) {
    d.setUTCDate(d.getUTCDate() - 1);
    if (d.getUTCDay() % 6 !== 0) back--;
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Fill an empty database with the sample builder, its subcontractors and about four weeks of site life. Does nothing when it is already there.
 * Photos are added only when `storage` is given (tests leave them out).
 */
export async function seed(ownerUrl: string, log: (m: string) => void = console.log, storage?: Storage): Promise<boolean> {
  const db = createDb(ownerUrl, 2);
  try {
    if ((await sql`select 1 from companies limit 1`.execute(db)).rows.length) {
      // Sample data from before voice notes: add only those.
      const old = (await sql`select 1 from companies c where c.slug = 'brackenhope' and not exists (select 1 from recordings)`.execute(db)).rows.length;
      if (old && storage) {
        await db.transaction().execute((trx) => addVoiceNotes(trx, storage));
        log(`sample data: added ${VOICE_NOTES.length} voice notes`);
        return true;
      }
      log('sample data: this database already has companies, nothing to do');
      return false;
    }
    await db.transaction().execute(async (trx) => {
      await fill(trx, storage);
      if (storage) await addVoiceNotes(trx, storage);
    });
    log(`sample data: ${SITES.length} sites, ${NOTES.length} notes, ${ISSUES.length + NOTES.filter((n) => n.issue).length} issues, ${NEWS.length} news`);
    return true;
  } finally {
    await db.destroy();
  }
}

/** Spoken notes join the queue like real ones, so their words are really written by the speech service. */
async function addVoiceNotes(trx: Trx, storage: Storage) {
  const c = seedData.companies.find((x) => x.slug === 'brackenhope')!.id;
  const user = (short: string) => seedData.users.find((u) => u.email === `${short}@barrow.test`)!;
  const at = (d: number, t: string) => new Date(Math.min(Date.now() - 120_000, onSite(workDay(d), t, TZ).getTime())).toISOString();
  for (const v of VOICE_NOTES) {
    const site = (await sql<any>`select id from sites where company_id = ${c} and name = ${SITES.find((s) => s.key === v.site)!.name}`.execute(trx)).rows[0];
    if (!site) continue; // renamed or removed since
    const area = (await sql<any>`select id from areas where site_id = ${site.id} and name = ${v.area ?? ''} and archived_at is null`.execute(trx)).rows[0]?.id ?? null;
    const u = user(v.who);
    const when = at(v.d, v.t);
    const add = async (column: 'note_id' | 'issue_id', id: string, by: string, file: string, stage: PhotoStage, moment: string) => {
      const a = await normaliseAudio(readFileSync(join(infra, 'voice', `${file}.mp3`)));
      const key = `companies/${c}/${column === 'note_id' ? 'notes' : 'issues'}/${id}/${randomUUID()}.mp3`;
      await storage.putFile(key, a.data, 'audio/mpeg');
      await sql`insert into recordings (company_id, ${sql.ref(column)}, stage, uploaded_by, client_recording_id, object_key, size_bytes, seconds, sha256, created_at) values (${c}, ${id}, ${stage}, ${by}, ${randomUUID()}, ${key}, ${a.data.length}, ${a.seconds}, ${a.sha256}, ${moment})`.execute(trx);
    };
    const note = (await sql<any>`insert into notes (company_id, site_id, area_id, author_user_id, author_name, author_employer, text, note_date, idempotency_key, client_created_at, created_at)
      values (${c}, ${site.id}, ${area}, ${u.id}, ${u.name}, ${u.employer ?? null}, '', ${workDay(v.d)}, ${randomUUID()}, ${when}, ${when}) returning id`.execute(trx)).rows[0].id;
    await add('note_id', note, u.id, v.file, 'before', when);
    if (v.corrected) await sql`update recordings set state = 'ready', words = ${v.corrected}, language = 'ar', words_edited_at = ${when}, words_edited_by = ${u.name} where note_id = ${note}`.execute(trx);
    if (!v.issue) continue;
    const owner = user(v.issue.owner);
    const lead = user('supervisor');
    const done = at(v.d, v.issue.fixed.t);
    const later = (n: number) => new Date(Date.parse(when) + n * 60_000).toISOString();
    const issue = (await sql<any>`insert into issues (company_id, site_id, area_id, note_id, kind, priority, status, text, reporter_user_id, reporter_name, owner_user_id, owner_name, idempotency_key, client_created_at, created_at, first_action_at, outcome, done_note, closed_by_name, closed_at, updated_at)
      values (${c}, ${site.id}, ${area}, ${note}, 'hazard', ${v.issue.priority}, 'closed', '', ${u.id}, ${u.name}, ${owner.id}, ${owner.name}, ${randomUUID()}, ${when}, ${when}, ${later(15)}, 'fixed', '', ${owner.name}, ${done}, ${done}) returning id`.execute(trx)).rows[0].id;
    await add('issue_id', issue, u.id, v.file, 'before', when);
    await add('issue_id', issue, owner.id, v.issue.fixed.file, 'after', done);
    for (const [who, type, data, moment] of [[lead, 'from_note', {}, later(14)], [lead, 'owner', { ownerName: owner.name }, later(15)], [owner, 'closed', { outcome: 'fixed' }, done]] as const)
      await sql`insert into issue_events (company_id, issue_id, actor_user_id, actor_name, type, data, created_at) values (${c}, ${issue}, ${who.id}, ${who.name}, ${type}, ${JSON.stringify(data)}::jsonb, ${moment})`.execute(trx);
  }
}

async function fill(trx: Trx, storage?: Storage) {
  const now = Date.now();
  // Nothing in the sample happened in the future: things planned for later today are pulled back to just before now, in order.
  let late = 0;
  const at = (d: number, t: string) => {
    const x = onSite(workDay(d), t, TZ).getTime();
    return new Date(x <= now ? x : now - 60_000 * Math.max(1, 20 - late++)).toISOString();
  };
  const user = (short: string) => seedData.users.find((u) => u.email === `${short}@barrow.test`)!;
  const company = (slug: string) => seedData.companies.find((c) => c.slug === slug)!;
  const siteId = new Map<string, string>();
  const areaId = new Map<string, string>();
  const area = (site: string, name?: string) => {
    if (!name) return null;
    const id = areaId.get(`${site}/${name}`);
    if (!id) throw new Error(`sample data: no area ${name} on ${site}`);
    return id;
  };

  for (const c of seedData.companies) {
    const settings = { newsApproval: c.slug === 'tallgate' ? 'requires_approval' : 'none', siteContact: c.slug === 'brackenhope' ? 'Ruth Calloway, 020 5550 101' : null, emergencyNumber: '111', timeZone: TZ };
    await sql`insert into companies (id, slug, name, type, settings) values (${c.id}, ${c.slug}, ${c.name}, ${c.type}, ${JSON.stringify(settings)}::jsonb)`.execute(trx);
    await sql`insert into audit_log (company_id, actor_name, action, target_type, target_id, metadata) values (${c.id}, 'Sample data', 'company.create', 'company', ${c.id}, ${JSON.stringify({ name: c.name })}::jsonb)`.execute(trx);
  }
  for (const s of SITES) {
    const c = company(s.company).id;
    const id = (await sql<any>`insert into sites (company_id, name, address, status) values (${c}, ${s.name}, ${s.address}, ${s.status ?? 'active'}) returning id`.execute(trx)).rows[0].id;
    siteId.set(s.key, id);
    for (const [i, name] of s.areas.entries()) areaId.set(`${s.key}/${name}`, (await sql<any>`insert into areas (company_id, site_id, name, position) values (${c}, ${id}, ${name}, ${i}) returning id`.execute(trx)).rows[0].id);
  }
  for (const u of seedData.users) {
    await sql`insert into users (id, keycloak_sub, email, display_name, is_platform_admin) values (${u.id}, ${u.id}, ${u.email}, ${u.name}, ${!!u.platformAdmin})`.execute(trx);
    for (const [i, m] of u.memberships.entries()) {
      const pending = m.role === 'pending';
      const c = company(m.company).id;
      await sql`insert into memberships (company_id, user_id, role, status, full_name, employer, trade, phone, requested_at) values (${c}, ${u.id}, ${pending ? 'worker' : m.role}, ${pending ? 'pending' : 'active'}, ${u.name}, ${u.employer ?? null}, ${u.trade ?? null}, ${u.phone ?? null}, ${new Date(Date.parse(at(pending ? 1 : 20, '09:00')) + i * 1000).toISOString()})`.execute(trx);
      for (const s of m.sites) await sql`insert into site_members (site_id, company_id, user_id, status, requested_at) values (${siteId.get(s)}, ${c}, ${u.id}, ${pending ? 'pending' : 'active'}, ${at(pending ? 1 : 20, '09:00')})`.execute(trx);
    }
  }
  for (const t of TEMPLATES) await sql`insert into news_templates (company_id, name, kind, title, body, urgent) values (${company(t.company).id}, ${t.name}, ${t.kind}, ${t.title}, ${t.body}, ${!!t.urgent})`.execute(trx);

  const addPhotos = async (c: string, column: 'note_id' | 'issue_id', id: string, by: string, names: string[] | undefined, stage: PhotoStage, when: string) => {
    if (!storage) return;
    for (const name of names ?? []) {
      const file = join(infra, 'photos', `${name}.jpg`);
      if (!existsSync(file)) throw new Error(`sample data: missing photo ${file}`);
      const img = await stripAndNormalise(readFileSync(file));
      const key = `companies/${c}/${column === 'note_id' ? 'notes' : 'issues'}/${id}/${randomUUID()}.${img.ext}`;
      await storage.putFile(key, img.data, img.contentType);
      await sql`insert into photos (company_id, ${sql.ref(column)}, stage, uploaded_by, client_photo_id, object_key, content_type, size_bytes, sha256, created_at) values (${c}, ${id}, ${stage}, ${by}, ${randomUUID()}, ${key}, ${img.contentType}, ${img.data.length}, ${img.sha256}, ${when})`.execute(trx);
    }
  };
  const issueByText = new Map<string, string>();
  const addIssue = async (i: SeedIssue & { site: string; d: number; t: string; who: string; text: string }, noteId: string | null) => {
    const c = company(SITES.find((s) => s.key === i.site)!.company).id;
    const reporter = user(i.who);
    const owner = i.owner ? user(i.owner) : null;
    const made = at(i.d, i.t);
    const minutesLater = (n: number) => new Date(Math.min(now, Date.parse(made) + n * 60_000)).toISOString();
    const done = i.done && { ...i.done, at: at(i.done.d, i.done.t), by: user(i.done.who) };
    const id = (await sql<any>`insert into issues (company_id, site_id, area_id, note_id, kind, priority, status, text, reporter_user_id, reporter_name, owner_user_id, owner_name, idempotency_key, client_created_at, created_at, first_action_at, outcome, done_note, closed_by_name, closed_at, updated_at)
      values (${c}, ${siteId.get(i.site)}, ${area(i.site, i.area)}, ${noteId}, ${i.kind}, ${i.priority}, ${i.status}, ${i.text}, ${reporter.id}, ${reporter.name}, ${owner?.id ?? null}, ${owner?.name ?? null}, ${randomUUID()}, ${made}, ${made},
        ${owner ? minutesLater(25) : null}, ${done?.outcome ?? null}, ${done?.note ?? null}, ${done?.by.name ?? null}, ${done?.at ?? null}, ${done?.at ?? made}) returning id`.execute(trx)).rows[0].id as string;
    issueByText.set(i.text, id);
    const event = (type: string, who: { id: string; name: string }, when: string, data: object = {}) =>
      sql`insert into issue_events (company_id, issue_id, actor_user_id, actor_name, type, data, created_at) values (${c}, ${id}, ${who.id}, ${who.name}, ${type}, ${JSON.stringify(data)}::jsonb, ${when})`.execute(trx);
    const lead = c === company('brackenhope').id ? user(i.site === 'millbrook' ? 'grace' : 'supervisor') : (owner ?? reporter);
    await event(noteId ? 'from_note' : 'reported', noteId ? lead : reporter, made);
    if (owner) await event('owner', lead, minutesLater(25), { ownerName: owner.name });
    if (i.status === 'in_progress' && owner) await event('status', owner, minutesLater(60), { from: 'open', to: 'in_progress' });
    for (const x of i.comments ?? []) await event('comment', user(x.who), at(x.d, x.t), { text: x.text });
    if (done) await event('closed', done.by, done.at, { outcome: done.outcome });
    await addPhotos(c, 'issue_id', id, reporter.id, i.photos, 'before', made);
    if (done) await addPhotos(c, 'issue_id', id, done.by.id, i.done!.photos, 'after', done.at);
  };

  for (const n of NOTES) {
    const c = company(SITES.find((s) => s.key === n.site)!.company).id;
    const u = user(n.who);
    const when = at(n.d, n.t);
    const id = (await sql<any>`insert into notes (company_id, site_id, area_id, author_user_id, author_name, author_employer, text, note_date, visibility, idempotency_key, client_created_at, created_at)
      values (${c}, ${siteId.get(n.site)}, ${area(n.site, n.area)}, ${u.id}, ${u.name}, ${u.employer ?? null}, ${n.text}, ${workDay(n.d)}, ${n.crew ? 'crew' : 'site'}, ${randomUUID()}, ${when}, ${when}) returning id`.execute(trx)).rows[0].id;
    await addPhotos(c, 'note_id', id, u.id, n.photos, 'before', when);
    if (n.issue) await addIssue({ ...n.issue, site: n.site, d: n.d, t: n.t, who: n.who, area: n.area, text: n.text, photos: n.photos }, id);
  }
  for (const i of ISSUES) await addIssue(i as Parameters<typeof addIssue>[0], null);

  for (const n of NEWS) {
    const c = company(n.company).id;
    const u = user(n.who);
    const sent = at(n.d, n.t);
    const site = n.site ? siteId.get(n.site)! : null;
    const id = (await sql<any>`insert into news (company_id, site_id, kind, urgent, title, body, happens_at, status, created_by, created_by_name, created_at, sent_at)
      values (${c}, ${site}, ${n.kind}, ${!!n.urgent}, ${n.title}, ${n.body}, ${n.when ? onSite(workDay(n.when.d), n.when.t, TZ).toISOString() : null}, 'sent', ${u.id}, ${u.name}, ${sent}, ${sent}) returning id`.execute(trx)).rows[0].id;
    const people = seedData.users.filter((p) => p.memberships.some((m) => m.company === n.company && m.role !== 'pending' && (m.role === 'manager' || !n.site || m.sites.includes(n.site))));
    for (const [k, p] of people.entries()) {
      const short = p.email.split('@')[0]!;
      const read = n.read === 'all' || p.id === u.id || n.read.includes(short);
      const readAt = new Date(Math.min(now, Date.parse(sent) + (4 + k * 7) * 60_000)).toISOString();
      await sql`insert into news_recipients (news_id, company_id, user_id, delivered_at, delivered_via, read_at) values (${id}, ${c}, ${p.id}, ${readAt}, 'live', ${read ? readAt : null})`.execute(trx);
    }
  }

  const host = company('brackenhope').id;
  const room = (await sql<any>`insert into chat_rooms (host_company_id, site_id, name) values (${host}, ${siteId.get('harbour')}, 'Harbour Lane, all trades') returning id`.execute(trx)).rows[0].id;
  for (const c of seedData.companies) await sql`insert into chat_participants (room_id, company_id, joined, joined_at) values (${room}, ${c.id}, true, ${at(4, '16:00')})`.execute(trx);
  for (const m of CHAT) {
    const u = user(m.who);
    const c = company(m.company);
    let data = {};
    if (m.shareIssue) {
      const [text, id] = [...issueByText].find(([t]) => t.startsWith(m.shareIssue!))!;
      data = { issueId: id, kind: 'hazard', priority: 'urgent', status: 'open', siteName: 'Harbour Lane Apartments', areaName: 'Stair core', text };
    }
    await sql`insert into chat_messages (room_id, company_id, author_user_id, author_name, company_name, kind, body, data, created_at) values (${room}, ${c.id}, ${u.id}, ${u.name}, ${c.name}, ${m.shareIssue ? 'issue' : 'message'}, ${m.text}, ${JSON.stringify(data)}::jsonb, ${at(m.d, m.t)})`.execute(trx);
  }
}
