import { isValidISODate, isValidTime } from './dates';
import { MAX_AMOUNT_PAISE, sum } from './money';
import { checkShares } from './split';
import type { Expense, Settlement, User } from './types';

const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

/** Returns a list of problems with an expense record (empty = valid). */
export function expenseProblems(e: Partial<Expense>, userIds: Set<string>): string[] {
  const p: string[] = [];
  if (!isStr(e.id) || !e.id) p.push('missing id');
  if (!isStr(e.title) || !e.title.trim()) p.push('missing title');
  if (!isStr(e.notes)) p.push('notes must be text');
  if (!isInt(e.amount) || e.amount <= 0 || e.amount > MAX_AMOUNT_PAISE) p.push('invalid amount');
  if (!isValidISODate(e.date)) p.push('invalid date');
  if (!isValidTime(e.time)) p.push('invalid time');
  if (!isStr(e.payerId) || !userIds.has(e.payerId)) p.push('payer is not a known user');
  if (e.splitMethod !== 'equal' && e.splitMethod !== 'custom' && e.splitMethod !== 'percentage') p.push('invalid split method');
  if (!Array.isArray(e.shares) || e.shares.length === 0) {
    p.push('no participants');
  } else {
    const seen = new Set<string>();
    for (const s of e.shares) {
      if (!s || !isStr(s.userId) || !userIds.has(s.userId)) p.push('share for unknown user');
      else if (seen.has(s.userId)) p.push('duplicate participant');
      else seen.add(s.userId);
      if (!s || !isInt(s.amount) || s.amount < 0) p.push('invalid share amount');
      if (s && s.percentBp !== undefined && (!isInt(s.percentBp) || s.percentBp < 0 || s.percentBp > 10000)) p.push('invalid percentage');
    }
    if (isInt(e.amount) && e.shares.every((s) => s && isInt(s.amount))) {
      if (sum(e.shares.map((s) => s.amount)) !== e.amount) p.push('shares do not add up to the total');
      else if (e.splitMethod === 'percentage' && !checkShares('percentage', e.amount, e.shares).ok) p.push('percentages do not add up to 100%');
    }
    if (!Array.isArray(e.participantIds) || e.participantIds.length !== e.shares.length || e.shares.some((s) => !e.participantIds!.includes(s?.userId))) {
      p.push('participant list does not match shares');
    }
  }
  if (!isInt(e.createdAt) || !isInt(e.updatedAt)) p.push('invalid timestamps');
  return p;
}

export function settlementProblems(s: Partial<Settlement>, userIds: Set<string>): string[] {
  const p: string[] = [];
  if (!isStr(s.id) || !s.id) p.push('missing id');
  if (!isStr(s.fromId) || !userIds.has(s.fromId)) p.push('payer is not a known user');
  if (!isStr(s.toId) || !userIds.has(s.toId)) p.push('receiver is not a known user');
  if (s.fromId === s.toId) p.push('payer and receiver are the same person');
  if (!isInt(s.amount) || s.amount <= 0 || s.amount > MAX_AMOUNT_PAISE) p.push('invalid amount');
  if (!isValidISODate(s.date)) p.push('invalid date');
  if (!isValidTime(s.time)) p.push('invalid time');
  if (!isStr(s.note)) p.push('note must be text');
  if (s.status !== 'recorded' && s.status !== 'void') p.push('invalid status');
  if (!isInt(s.createdAt) || !isInt(s.updatedAt)) p.push('invalid timestamps');
  return p;
}

export function userProblems(u: Partial<User>): string[] {
  const p: string[] = [];
  if (!isStr(u.id) || !u.id) p.push('missing id');
  if (!isStr(u.name) || !u.name.trim()) p.push('missing name');
  if (!isStr(u.nameKey) || !u.nameKey) p.push('missing name key');
  if (typeof u.isDefault !== 'boolean') p.push('invalid default flag');
  if (!isInt(u.createdAt) || !isInt(u.updatedAt)) p.push('invalid timestamps');
  return p;
}
