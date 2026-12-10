import { sum } from './money';

export type SplitMethod = 'equal' | 'custom' | 'percentage';

export interface Share {
  userId: string;
  /** Share in paise. */
  amount: number;
  /** For percentage splits: basis points (1% = 100). */
  percentBp?: number;
}

/**
 * Equal split: each participant gets floor(total / n); the leftover paise
 * (always < n) are handed out one at a time in participant order. Callers put the
 * payer first, so the person who paid absorbs the extra paisa rather than others.
 * ₹100 / 3 -> 33.34, 33.33, 33.33.
 */
export function splitEqual(total: number, userIds: string[]): Share[] {
  const n = userIds.length;
  if (n === 0) return [];
  const base = Math.floor(total / n);
  let rem = total - base * n;
  return userIds.map((userId) => {
    const extra = rem > 0 ? 1 : 0;
    rem -= extra;
    return { userId, amount: base + extra };
  });
}

/**
 * Percentage split using the largest-remainder method: shares are floored, then the
 * leftover paise go to whoever lost the largest fraction (ties broken by order),
 * so shares always add up exactly to the total when percentages total 100%.
 */
export function splitPercent(total: number, parts: { userId: string; percentBp: number }[]): Share[] {
  const raw = parts.map((p, i) => {
    const numerator = total * p.percentBp; // exact share * 10000
    const floor = Math.floor(numerator / 10000);
    return { ...p, i, floor, frac: numerator - floor * 10000 };
  });
  let rem = total - sum(raw.map((r) => r.floor));
  const order = [...raw].sort((a, b) => b.frac - a.frac || a.i - b.i);
  const extra = new Map<number, number>();
  for (const r of order) {
    if (rem <= 0) break;
    if (r.percentBp === 0) continue;
    extra.set(r.i, 1);
    rem--;
  }
  return raw.map((r) => ({ userId: r.userId, amount: r.floor + (extra.get(r.i) ?? 0), percentBp: r.percentBp }));
}

/** Evenly divide 100% (10000 bp) among n people for a percentage-mode starting point. */
export function equalPercents(n: number): number[] {
  if (n === 0) return [];
  const base = Math.floor(10000 / n);
  let rem = 10000 - base * n;
  return Array.from({ length: n }, () => {
    const e = rem > 0 ? 1 : 0;
    rem -= e;
    return base + e;
  });
}

/** Payer first (if participating), then the remaining participants in the given order. */
export function orderParticipants(participantIds: string[], payerId: string): string[] {
  return participantIds.includes(payerId) ? [payerId, ...participantIds.filter((id) => id !== payerId)] : [...participantIds];
}

export interface SplitCheck {
  ok: boolean;
  allocated: number;
  /** total - allocated (custom) — positive means still unassigned. */
  remaining: number;
  /** Sum of percentages in bp (percentage mode). */
  percentTotal: number;
  error?: string;
}

export function checkShares(method: SplitMethod, total: number, shares: Share[]): SplitCheck {
  const allocated = sum(shares.map((s) => s.amount));
  const percentTotal = sum(shares.map((s) => s.percentBp ?? 0));
  const base = { allocated, remaining: total - allocated, percentTotal };
  if (shares.length === 0) return { ...base, ok: false, error: 'Please choose at least one person.' };
  if (shares.some((s) => !Number.isSafeInteger(s.amount) || s.amount < 0)) return { ...base, ok: false, error: 'A part cannot be less than zero.' };
  if (method === 'percentage' && percentTotal !== 10000) {
    return { ...base, ok: false, error: `The % must add up to 100 (now ${(percentTotal / 100).toFixed(2).replace(/\.00$/, '')}%).` };
  }
  if (allocated !== total) {
    return { ...base, ok: false, error: allocated < total ? 'The parts add up to less than the total.' : 'The parts add up to more than the total.' };
  }
  return { ...base, ok: true };
}
