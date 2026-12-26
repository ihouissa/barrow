import { sql } from 'kysely';
import type { Deps } from '../deps.js';
import { withContext, type DbContext, type Trx } from '../db.js';

export interface NewsRow { id: string; company_id: string; site_id: string | null; kind: string; urgent: boolean; include_subcontractors: boolean; created_by: string | null }

/**
 * Choose who gets the news and write one row each, inside the caller's transaction.
 * The writer counts as having read it. Returns the people who still need to be told.
 * Site news goes to people on that site plus the managers. A person's topic filter applies unless the news is urgent.
 */
export async function addRecipients(trx: Trx, n: NewsRow): Promise<string[]> {
  const r = await sql<{ user_id: string }>`
    insert into news_recipients (news_id, company_id, user_id, delivered_at, read_at)
    select ${n.id}, ${n.company_id}, m.user_id, case when m.user_id = ${n.created_by} then now() end, case when m.user_id = ${n.created_by} then now() end from memberships m
    where m.company_id = ${n.company_id} and m.status = 'active'
      and (${n.include_subcontractors} or m.role <> 'subcontractor')
      and (m.role = 'manager' or exists (select 1 from site_members sm where sm.company_id = m.company_id and sm.user_id = m.user_id and sm.status = 'active' and (${n.site_id}::uuid is null or sm.site_id = ${n.site_id})))
      and (${n.urgent} or m.news_topics is null or ${n.kind} = any(m.news_topics))
    on conflict do nothing returning user_id`.execute(trx);
  await sql`update news set sent_at = now(), status = 'sent' where id = ${n.id}`.execute(trx);
  return r.rows.map((x) => x.user_id).filter((u) => u !== n.created_by);
}

/**
 * After commit: tell open apps, ping phones (the push holds only an id, the phone fetches the text), and email urgent news.
 * "Delivered" is stamped when a live app gets it, or when the phone fetches it.
 */
export async function deliverNews(deps: Deps, ctx: DbContext, newsId: string, userIds: string[]): Promise<void> {
  const { db, hub, push, mailer, log } = deps;
  await withContext(db, ctx, async (trx) => {
    const n = (await sql<any>`select * from news where id = ${newsId}`.execute(trx)).rows[0];
    if (!n) return;
    const people = (await sql<any>`select id, email from users where id = any(${userIds}::uuid[])`.execute(trx)).rows;
    const subs = (await sql<any>`select id, user_id, endpoint, p256dh, auth from push_subscriptions where user_id = any(${userIds}::uuid[])`.execute(trx)).rows;
    const logRow = (userId: string, channel: string, status: string, detail: string | null = null) =>
      sql`insert into notification_log (company_id, news_id, user_id, channel, status, detail) values (${n.company_id}, ${newsId}, ${userId}, ${channel}, ${status}, ${detail})`.execute(trx);
    for (const p of people) {
      if (!hub.toUser(p.id, 'news.new', { newsId, companyId: n.company_id })) continue;
      await sql`update news_recipients set delivered_at = coalesce(delivered_at, now()), delivered_via = coalesce(delivered_via, 'live') where news_id = ${newsId} and user_id = ${p.id}`.execute(trx);
      await logRow(p.id, 'live', 'delivered');
    }
    for (const s of subs) {
      const res = await push.ping(s, newsId, n.urgent);
      if (res === 'gone') await sql`delete from push_subscriptions where id = ${s.id}`.execute(trx);
      await logRow(s.user_id, 'push', res);
    }
    if (!n.urgent) return;
    for (const p of people) {
      if (!p.email) continue;
      try {
        await mailer.send({ to: p.email, subject: `Urgent: ${String(n.title).replace(/[\r\n]+/g, ' ')}`, text: `${n.body}\n\nOpen Barrow and press "I've read this".` });
        await logRow(p.id, 'email', 'sent');
      } catch (e) {
        log.warn(`news email failed: ${(e as Error).message}`);
        await logRow(p.id, 'email', 'failed', (e as Error).message);
      }
    }
  });
}
