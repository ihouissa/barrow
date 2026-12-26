import { sql } from 'kysely';
import { ISSUE_KINDS, numbersQuery, numbersSchema } from '@barrow/shared';
import { dbContext } from '../auth.js';
import { withContext } from '../db.js';
import { readSettings } from '../services/settings.js';
import { type ZPlugin } from './_zod.js';

/** A few weekly numbers for one site or the whole company. Weeks start on Monday in the company's time zone. */
export const numbersRoutes: ZPlugin = async (app) => {
  const { db, authn } = app.deps;
  app.get('/v1/console/numbers', {
    onRequest: authn.guard({ company: 'supervisor' }),
    schema: { tags: ['numbers'], querystring: numbersQuery, response: { 200: numbersSchema } },
  }, async (req) => withContext(db, dbContext(req.auth), async (trx) => {
    const co = req.auth.companyId!;
    const site = req.query.siteId ?? null;
    const tz = (await readSettings(trx, co)).timeZone;
    const here = sql`company_id = ${co} and removed_at is null and (${site}::uuid is null or site_id = ${site})`;
    const weeks = (await sql<any>`
      with w as (select generate_series(date_trunc('week', now() at time zone ${tz}) - (${req.query.weeks - 1}::int * interval '1 week'), date_trunc('week', now() at time zone ${tz}), interval '1 week') as d),
           r as (select d at time zone ${tz} as a, (d + interval '1 week') at time zone ${tz} as b from w)
      select r.a as week_start,
        (select count(*) from notes where ${here} and client_created_at >= r.a and client_created_at < r.b)::int as notes,
        (select count(*) from issues where ${here} and client_created_at >= r.a and client_created_at < r.b)::int as opened,
        (select count(*) from issues where ${here} and closed_at >= r.a and closed_at < r.b)::int as closed
      from r order by r.a`.execute(trx)).rows;
    const from = weeks[0].week_start;
    const kinds = (await sql<any>`select kind, count(*)::int as n from issues where ${here} and status <> 'closed' group by kind`.execute(trx)).rows;
    const mid = (await sql<any>`select percentile_cont(0.5) within group (order by extract(epoch from first_action_at - client_created_at)) filter (where first_action_at is not null) / 3600 as first,
      percentile_cont(0.5) within group (order by extract(epoch from closed_at - client_created_at)) filter (where closed_at is not null) / 86400 as close from issues where ${here} and client_created_at >= ${from}`.execute(trx)).rows[0];
    const read = (await sql<any>`select count(*)::int as n, count(r.read_at)::int as read from news_recipients r join news n on n.id = r.news_id where n.company_id = ${co} and n.sent_at >= ${from} and (${site}::uuid is null or n.site_id is null or n.site_id = ${site})`.execute(trx)).rows[0];
    const round = (v: unknown) => (v == null ? null : Math.round(Math.max(0, Number(v)) * 10) / 10);
    return {
      weeks: weeks.map((w) => ({ weekStart: w.week_start, notes: w.notes, issuesOpened: w.opened, issuesClosed: w.closed })),
      openByKind: ISSUE_KINDS.map((kind) => ({ kind, open: kinds.find((k) => k.kind === kind)?.n ?? 0 })).filter((k) => k.open).sort((x, y) => y.open - x.open),
      hoursToFirstAction: round(mid.first), daysToClose: round(mid.close), newsReadShare: read.n ? Math.round((read.read / read.n) * 100) / 100 : null,
    };
  }));
};
