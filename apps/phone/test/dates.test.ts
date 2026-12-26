import { addDays, dayLabel, dayOf, onSite, timeAgo, whenLabel } from '@barrow/shared';
import { describe, expect, it } from 'vitest';

describe('dates on site', () => {
  it('uses the day at the site, not the day in London', () => {
    expect(dayOf('2026-03-13T18:00:00Z', 'Pacific/Auckland')).toBe('2026-03-14');
    expect(dayOf('2026-03-13T18:00:00Z', 'Asia/Dubai')).toBe('2026-03-13');
  });
  it('turns a clock time on site into the right moment, in summer and winter time', () => {
    expect(onSite('2026-01-15', '07:00', 'Pacific/Auckland').toISOString()).toBe('2026-01-14T18:00:00.000Z');
    expect(onSite('2026-07-15', '07:00', 'Pacific/Auckland').toISOString()).toBe('2026-07-14T19:00:00.000Z');
    expect(onSite('2026-07-15', '07:00', 'Asia/Dubai').toISOString()).toBe('2026-07-15T03:00:00.000Z');
  });
  it('says today, yesterday, tomorrow, or the full day', () => {
    expect([0, -1, 1].map((n) => dayLabel(addDays('2026-03-14', n), '2026-03-14'))).toEqual(['Today', 'Yesterday', 'Tomorrow']);
    expect(dayLabel('2026-03-09', '2026-03-14')).toMatch(/^Monday,? 9 March$/);
    expect(dayLabel('2025-03-10', '2026-03-14')).toContain('2025');
    expect(whenLabel('2026-03-13T21:30:00Z', 'Pacific/Auckland', Date.parse('2026-03-13T20:00:00Z'))).toMatch(/^Today, 10:30/);
  });
  it('counts back in plain words', () => {
    const now = Date.parse('2026-03-14T12:00:00Z');
    const ago = (min: number) => timeAgo(new Date(now - min * 60_000).toISOString(), now);
    expect([ago(0), ago(5), ago(60), ago(180), ago(60 * 24), ago(60 * 24 * 4)]).toEqual(['just now', '5 min ago', '1 hour ago', '3 hours ago', 'yesterday', '4 days ago']);
  });
});
