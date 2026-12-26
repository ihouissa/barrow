// Dates and times as people on site read them. Everything is shown in the company's time zone, not the phone's.
const LOCALE = 'en-NZ';
const fmt = (o: Intl.DateTimeFormatOptions) => (iso: string, timeZone?: string) => new Intl.DateTimeFormat(LOCALE, { ...o, timeZone }).format(new Date(iso));

/** The calendar day (2026-03-14) at a moment, in a time zone. */
export const dayOf = (at: string | number | Date = Date.now(), timeZone?: string): string => {
  // From the parts: a small Node or browser build may not know a locale that writes 2026-12-24 by itself.
  const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
export const clock = fmt({ hour: 'numeric', minute: '2-digit' });
export const dateTime = fmt({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const DAY = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(utc(day) + n * DAY).toISOString().slice(0, 10);
/** "Today", "Yesterday", "Friday 13 March", and the year when it is not this one. */
export function dayLabel(day: string, today: string): string {
  const diff = (utc(today) - utc(day)) / DAY;
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric', timeZone: 'UTC' }).format(utc(day));
}
/** "Today, 10:30 am" */
export const whenLabel = (iso: string, timeZone?: string, now: number = Date.now()) => `${dayLabel(dayOf(iso, timeZone), dayOf(now, timeZone))}, ${clock(iso, timeZone)}`;

export function timeAgo(iso: string, now: number = Date.now()): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** Turn a day and a clock time on site into a moment. */
export function onSite(day: string, time: string, timeZone?: string): Date {
  const guess = Date.parse(`${day}T${time}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess).map((x) => [x.type, x.value]));
  return new Date(guess - (Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - guess));
}
