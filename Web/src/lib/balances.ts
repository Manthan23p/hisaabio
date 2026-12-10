import type { Expense, Settlement } from './types';

export interface Debt {
  from: string;
  to: string;
  amount: number;
}

export interface UserTotals {
  /** Total paid for expenses (as payer). */
  paid: number;
  /** Their own share of expenses. */
  share: number;
  /** Recorded settlement payments sent. */
  settledPaid: number;
  /** Recorded settlement payments received. */
  settledReceived: number;
  /** Net position: positive = others owe them, negative = they owe others. */
  net: number;
}

export interface Ledger {
  /** Pairwise outstanding keyed "a|b" with a < b. Positive = a owes b; negative = b owes a. */
  pairs: Map<string, number>;
  totals: Map<string, UserTotals>;
}

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function addOwe(pairs: Map<string, number>, debtor: string, creditor: string, amount: number) {
  if (debtor === creditor || amount === 0) return;
  const k = key(debtor, creditor);
  const sign = debtor < creditor ? 1 : -1;
  pairs.set(k, (pairs.get(k) ?? 0) + sign * amount);
}

function totalsFor(map: Map<string, UserTotals>, id: string): UserTotals {
  let t = map.get(id);
  if (!t) {
    t = { paid: 0, share: 0, settledPaid: 0, settledReceived: 0, net: 0 };
    map.set(id, t);
  }
  return t;
}

export function emptyTotals(): UserTotals {
  return { paid: 0, share: 0, settledPaid: 0, settledReceived: 0, net: 0 };
}

/**
 * Build the full ledger from the original expenses (payer + each participant's share)
 * and every *recorded* settlement. Voided settlements and suggested payments never
 * affect balances.
 */
export function buildLedger(expenses: Expense[], settlements: Settlement[], userIds: string[] = []): Ledger {
  const pairs = new Map<string, number>();
  const totals = new Map<string, UserTotals>();
  for (const id of userIds) totalsFor(totals, id);

  for (const e of expenses) {
    totalsFor(totals, e.payerId).paid += e.amount;
    for (const s of e.shares) {
      totalsFor(totals, s.userId).share += s.amount;
      addOwe(pairs, s.userId, e.payerId, s.amount);
    }
  }
  for (const p of settlements) {
    if (p.status !== 'recorded') continue;
    totalsFor(totals, p.fromId).settledPaid += p.amount;
    totalsFor(totals, p.toId).settledReceived += p.amount;
    // A payment from -> to reduces what `from` owes `to`.
    addOwe(pairs, p.fromId, p.toId, -p.amount);
  }
  for (const t of totals.values()) {
    t.net = t.paid - t.share + t.settledPaid - t.settledReceived;
  }
  return { pairs, totals };
}

/** How much `a` currently owes `b` directly (negative means `b` owes `a`). */
export function pairOutstanding(ledger: Ledger, a: string, b: string): number {
  if (a === b) return 0;
  const v = ledger.pairs.get(key(a, b)) ?? 0;
  return a < b ? v : 0 - v; // 0 - v avoids -0
}

/** Every non-zero direct relationship as a debt from debtor to creditor. */
export function directDebts(ledger: Ledger): Debt[] {
  const out: Debt[] = [];
  for (const [k, v] of ledger.pairs) {
    if (v === 0) continue;
    const [a, b] = k.split('|');
    out.push(v > 0 ? { from: a, to: b, amount: v } : { from: b, to: a, amount: -v });
  }
  return out.sort((x, y) => y.amount - x.amount || x.from.localeCompare(y.from) || x.to.localeCompare(y.to));
}

/**
 * Minimise the number of payments while preserving every user's final net balance:
 * repeatedly match the largest debtor with the largest creditor.
 */
export function simplifyDebts(ledger: Ledger): Debt[] {
  return greedySettle(new Map([...ledger.totals].map(([id, t]) => [id, t.net])));
}

/** Greedy min-cash-flow over a map of net balances (positive = should receive). Deterministic. */
export function greedySettle(nets: Map<string, number>): Debt[] {
  const creditors: { id: string; amt: number }[] = [];
  const debtors: { id: string; amt: number }[] = [];
  for (const [id, net] of nets) {
    if (net > 0) creditors.push({ id, amt: net });
    else if (net < 0) debtors.push({ id, amt: -net });
  }
  const byAmt = (a: { id: string; amt: number }, b: { id: string; amt: number }) => b.amt - a.amt || a.id.localeCompare(b.id);
  const out: Debt[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(byAmt);
    debtors.sort(byAmt);
    const c = creditors[0];
    const d = debtors[0];
    const amt = Math.min(c.amt, d.amt);
    out.push({ from: d.id, to: c.id, amount: amt });
    c.amt -= amt;
    d.amt -= amt;
    if (c.amt === 0) creditors.shift();
    if (d.amt === 0) debtors.shift();
  }
  return out;
}

/**
 * Simplified settlement plan that stays stable as payments are recorded.
 *
 * 1. Simplify the balances from expenses alone (fewest payments, mutual debts cancelled).
 * 2. Subtract every recorded payment from that plan, edge by edge. A full or partial
 *    payment along a suggested edge therefore reduces only that edge — other people's
 *    suggestions are untouched — and an overpayment flips into a refund edge.
 * 3. Cancel any remaining mutual amounts between the same two people.
 * If off-plan payments leave more transactions than the base plan, fall back to a
 * fresh simplification of the current balances. Either way every user's net balance
 * is preserved exactly.
 */
export function settlementPlan(ledger: Ledger, settlements: Settlement[]): Debt[] {
  const expenseNets = new Map([...ledger.totals].map(([id, t]) => [id, t.paid - t.share]));
  const base = greedySettle(expenseNets);
  const pairs = new Map<string, number>();
  for (const d of base) addOwe(pairs, d.from, d.to, d.amount);
  for (const s of settlements) if (s.status === 'recorded') addOwe(pairs, s.fromId, s.toId, -s.amount);
  const residual = directDebts({ pairs, totals: ledger.totals });
  if (residual.length <= base.length) return residual;
  return simplifyDebts(ledger);
}

/** Outstanding amount `from` owes `to` within a debt list (negative if `to` owes `from`). */
export function debtBetween(debts: Debt[], from: string, to: string): number {
  let v = 0;
  for (const d of debts) {
    if (d.from === from && d.to === to) v += d.amount;
    if (d.from === to && d.to === from) v -= d.amount;
  }
  return v;
}

/** Net effect of a debt list on one user: positive = they receive overall. */
export function netOf(debts: Debt[], userId: string): number {
  let n = 0;
  for (const d of debts) {
    if (d.to === userId) n += d.amount;
    if (d.from === userId) n -= d.amount;
  }
  return n;
}

/** Split a debt list into what `userId` must pay and what they will receive. */
export function obligationsFor(debts: Debt[], userId: string) {
  const pay = debts.filter((d) => d.from === userId);
  const receive = debts.filter((d) => d.to === userId);
  return {
    pay,
    receive,
    payTotal: pay.reduce((a, d) => a + d.amount, 0),
    receiveTotal: receive.reduce((a, d) => a + d.amount, 0),
  };
}
