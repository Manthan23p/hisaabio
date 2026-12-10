import type { Expense, Settlement, User } from './types';
import { inPeriod, type Period } from './dates';
import type { SplitMethod } from './split';

export type SortKey = 'newest' | 'oldest' | 'highest' | 'lowest';

export interface ExpenseFilter {
  search: string;
  period: Period;
  payerId: string; // '' = any
  participantId: string; // '' = any
  method: SplitMethod | '';
  sort: SortKey;
}

const stamp = (e: Expense) => `${e.date}T${e.time || '00:00'}|${String(e.createdAt).padStart(15, '0')}`;

export function sortExpenses(list: Expense[], sort: SortKey): Expense[] {
  const out = [...list];
  switch (sort) {
    case 'oldest':
      return out.sort((a, b) => stamp(a).localeCompare(stamp(b)));
    case 'highest':
      return out.sort((a, b) => b.amount - a.amount || stamp(b).localeCompare(stamp(a)));
    case 'lowest':
      return out.sort((a, b) => a.amount - b.amount || stamp(b).localeCompare(stamp(a)));
    default:
      return out.sort((a, b) => stamp(b).localeCompare(stamp(a)));
  }
}

export type HistoryView = 'all' | 'bills' | 'paybacks';

export type HistoryItem = { kind: 'bill'; e: Expense } | { kind: 'payback'; s: Settlement };

const itemStamp = (it: HistoryItem) =>
  it.kind === 'bill' ? stamp(it.e) : `${it.s.date}T${it.s.time || '00:00'}|${String(it.s.createdAt).padStart(15, '0')}`;
const itemAmount = (it: HistoryItem) => (it.kind === 'bill' ? it.e.amount : it.s.amount);

/** Sort a mixed list of bills and paybacks with the same rules as expenses. */
export function sortHistory(list: HistoryItem[], sort: SortKey): HistoryItem[] {
  const out = [...list];
  switch (sort) {
    case 'oldest':
      return out.sort((a, b) => itemStamp(a).localeCompare(itemStamp(b)));
    case 'highest':
      return out.sort((a, b) => itemAmount(b) - itemAmount(a) || itemStamp(b).localeCompare(itemStamp(a)));
    case 'lowest':
      return out.sort((a, b) => itemAmount(a) - itemAmount(b) || itemStamp(b).localeCompare(itemStamp(a)));
    default:
      return out.sort((a, b) => itemStamp(b).localeCompare(itemStamp(a)));
  }
}

/**
 * Paybacks use the same filters as bills: dates, "who paid" (the giver),
 * "person in it" (giver or receiver) and search (names and note).
 * Split type only applies to bills, so it is ignored here.
 */
export function filterPaybacks(list: Settlement[], users: Map<string, User>, f: ExpenseFilter): Settlement[] {
  const q = f.search.trim().toLocaleLowerCase('en-IN');
  return list.filter((s) => {
    if (!inPeriod(s.date, f.period)) return false;
    if (f.payerId && s.fromId !== f.payerId) return false;
    if (f.participantId && s.fromId !== f.participantId && s.toId !== f.participantId) return false;
    if (q) {
      const hay = `${users.get(s.fromId)?.name ?? ''}\n${users.get(s.toId)?.name ?? ''}\n${s.note}\npayback`.toLocaleLowerCase('en-IN');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Search matches title, notes, payer name or any participant name (case-insensitive). */
export function filterExpenses(list: Expense[], users: Map<string, User>, f: ExpenseFilter): Expense[] {
  const q = f.search.trim().toLocaleLowerCase('en-IN');
  const result = list.filter((e) => {
    if (!inPeriod(e.date, f.period)) return false;
    if (f.payerId && e.payerId !== f.payerId) return false;
    if (f.participantId && !e.participantIds.includes(f.participantId)) return false;
    if (f.method && e.splitMethod !== f.method) return false;
    if (q) {
      const names = [e.payerId, ...e.participantIds].map((id) => users.get(id)?.name ?? '').join('\n');
      const hay = `${e.title}\n${e.notes}\n${names}`.toLocaleLowerCase('en-IN');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  return sortExpenses(result, f.sort);
}
