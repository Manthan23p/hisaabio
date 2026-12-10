/** Local-date helpers. Dates are stored as 'YYYY-MM-DD' strings in the user's local time zone. */

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now = new Date()): string {
  return toISODate(now);
}

export function nowTime(now = new Date()): string {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function isValidISODate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toISODate(fromISODate(s)) === s;
}

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && (s === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Weeks start on Monday. */
export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (r.getDay() + 6) % 7;
  return addDays(r, -dow);
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}

export type PeriodKey = 'all' | 'today' | 'week' | 'month' | 'lastMonth' | 'year' | 'custom';

export interface Period {
  key: PeriodKey;
  /** Inclusive bounds; empty string = open. */
  from: string;
  to: string;
}

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  all: 'All time',
  today: 'Today',
  week: 'This week',
  month: 'This month',
  lastMonth: 'Last month',
  year: 'This year',
  custom: 'Pick dates',
};

export function resolvePeriod(key: PeriodKey, custom: { from: string; to: string } = { from: '', to: '' }, now = new Date()): Period {
  const t = toISODate(now);
  switch (key) {
    case 'today':
      return { key, from: t, to: t };
    case 'week':
      return { key, from: toISODate(startOfWeek(now)), to: toISODate(addDays(startOfWeek(now), 6)) };
    case 'month':
      return { key, from: toISODate(startOfMonth(now)), to: toISODate(endOfMonth(now)) };
    case 'lastMonth': {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return { key, from: toISODate(lm), to: toISODate(endOfMonth(lm)) };
    }
    case 'year':
      return { key, from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
    case 'custom': {
      let { from, to } = custom;
      if (from && to && from > to) [from, to] = [to, from];
      return { key, from, to };
    }
    default:
      return { key: 'all', from: '', to: '' };
  }
}

export function inPeriod(date: string, p: Period): boolean {
  return (!p.from || date >= p.from) && (!p.to || date <= p.to);
}

export function describePeriod(p: Period): string {
  if (p.key !== 'custom') return PERIOD_LABELS[p.key];
  if (p.from && p.to) return `${formatDateShort(p.from)} – ${formatDate(p.to)}`;
  if (p.from) return `From ${formatDate(p.from)}`;
  if (p.to) return `Until ${formatDate(p.to)}`;
  return 'All time';
}

const dFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dFmtShort = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const mFmt = new Intl.DateTimeFormat('en-IN', { month: 'short' });
const myFmt = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });

export function formatDate(iso: string): string {
  return dFmt.format(fromISODate(iso));
}
export function formatDateShort(iso: string): string {
  return dFmtShort.format(fromISODate(iso));
}

/** "9:05 pm" from "21:05". */
export function formatTime(t: string): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
}

export function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  return `${formatDate(toISODate(d))}, ${formatTime(nowTime(d))}`;
}

/** "Today", "Yesterday", or a date. */
export function relativeDay(iso: string, now = new Date()): string {
  if (iso === toISODate(now)) return 'Today';
  if (iso === toISODate(addDays(now, -1))) return 'Yesterday';
  return formatDate(iso);
}

export interface Bucket {
  key: string;
  label: string;
  longLabel: string;
  from: string;
  to: string;
}

export function lastWeeks(n: number, now = new Date()): Bucket[] {
  const start = startOfWeek(now);
  return Array.from({ length: n }, (_, i) => {
    const s = addDays(start, -7 * (n - 1 - i));
    const e = addDays(s, 6);
    return {
      key: toISODate(s),
      label: dFmtShort.format(s),
      longLabel: `Week of ${dFmtShort.format(s)} – ${dFmtShort.format(e)}`,
      from: toISODate(s),
      to: toISODate(e),
    };
  });
}

export function lastMonths(n: number, now = new Date()): Bucket[] {
  return Array.from({ length: n }, (_, i) => {
    const s = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return {
      key: toISODate(s),
      label: mFmt.format(s),
      longLabel: myFmt.format(s),
      from: toISODate(s),
      to: toISODate(endOfMonth(s)),
    };
  });
}
