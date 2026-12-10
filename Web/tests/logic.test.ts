import { describe, expect, it } from 'vitest';
import { formatINR, parsePercent, parseRupees, paiseToInput, sum } from '../src/lib/money';
import { checkShares, equalPercents, orderParticipants, splitEqual, splitPercent } from '../src/lib/split';
import { buildLedger, debtBetween, directDebts, netOf, obligationsFor, pairOutstanding, settlementPlan, simplifyDebts } from '../src/lib/balances';
import { filterExpenses, filterPaybacks, sortHistory, type ExpenseFilter } from '../src/lib/filters';
import { inPeriod, lastMonths, lastWeeks, resolvePeriod } from '../src/lib/dates';
import { unzipSync, strFromU8 } from 'fflate';
import { buildXlsx, colName } from '../src/lib/xlsx';
import { historySheets } from '../src/lib/historyExport';
import type { Expense, Settlement, User } from '../src/lib/types';
import { cleanName, nameKey } from '../src/lib/names';
import { newId } from '../src/lib/ids';

const users: User[] = ['you:YOU', 'u1:User 1', 'u2:User 2', 'u3:User 3'].map((s, i) => {
  const [id, name] = s.split(':');
  return { id, name, nameKey: nameKey(name), isDefault: id === 'you', createdAt: i, updatedAt: i };
});
const userMap = new Map(users.map((u) => [u.id, u]));

let seq = 0;
function exp(payerId: string, amount: number, shares: [string, number][], extra: Partial<Expense> = {}): Expense {
  seq++;
  return {
    id: `e${seq}`,
    title: `Expense ${seq}`,
    notes: '',
    amount,
    date: '2026-10-10',
    time: '',
    payerId,
    splitMethod: 'custom',
    shares: shares.map(([userId, amount]) => ({ userId, amount })),
    participantIds: shares.map(([u]) => u),
    createdAt: seq,
    updatedAt: seq,
    ...extra,
  };
}
function pay(fromId: string, toId: string, amount: number, status: Settlement['status'] = 'recorded'): Settlement {
  seq++;
  return { id: `s${seq}`, fromId, toId, amount, date: '2026-10-11', time: '10:00', note: '', status, createdAt: seq, updatedAt: seq };
}

describe('money', () => {
  it('parses rupees to integer paise without float error', () => {
    expect(parseRupees('100')).toBe(10000);
    expect(parseRupees('33.34')).toBe(3334);
    expect(parseRupees('0.1')).toBe(10);
    expect(parseRupees('1,234.5')).toBe(123450);
    expect(parseRupees('₹ 99')).toBe(9900);
    expect(parseRupees('.5')).toBe(50);
    expect(parseRupees('1.234')).toBeNull();
    expect(parseRupees('-5')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('')).toBeNull();
  });
  it('formats INR', () => {
    expect(formatINR(46700)).toBe('₹467');
    expect(formatINR(3334)).toBe('₹33.34');
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(paiseToInput(3330)).toBe('33.30');
    expect(paiseToInput(500)).toBe('5');
  });
  it('parses percentages to basis points', () => {
    expect(parsePercent('33.33')).toBe(3333);
    expect(parsePercent('100')).toBe(10000);
    expect(parsePercent('12.5%')).toBe(1250);
    expect(parsePercent('1.111')).toBeNull();
  });
});

describe('splits', () => {
  it('equal split of ₹100 among 3 gives 33.34 / 33.33 / 33.33 (payer first)', () => {
    const order = orderParticipants(['u1', 'you', 'u2'], 'you');
    expect(order).toEqual(['you', 'u1', 'u2']);
    const s = splitEqual(10000, order);
    expect(s.map((x) => x.amount)).toEqual([3334, 3333, 3333]);
    expect(checkShares('equal', 10000, s).ok).toBe(true);
  });

  it('custom split ₹20/₹40/₹40 validates; mismatches are rejected', () => {
    const ok = [
      { userId: 'you', amount: 2000 },
      { userId: 'u1', amount: 4000 },
      { userId: 'u2', amount: 4000 },
    ];
    expect(checkShares('custom', 10000, ok).ok).toBe(true);
    const bad = checkShares('custom', 10000, [...ok.slice(0, 2), { userId: 'u2', amount: 3999 }]);
    expect(bad.ok).toBe(false);
    expect(bad.remaining).toBe(1);
    expect(checkShares('custom', 10000, [{ userId: 'you', amount: -1 }, { userId: 'u1', amount: 10001 }]).ok).toBe(false);
  });

  it('percentage split must total 100% and shares always equal the total', () => {
    const s = splitPercent(10000, [
      { userId: 'you', percentBp: 3333 },
      { userId: 'u1', percentBp: 3333 },
      { userId: 'u2', percentBp: 3334 },
    ]);
    expect(sum(s.map((x) => x.amount))).toBe(10000);
    expect(checkShares('percentage', 10000, s).ok).toBe(true);
    const bad = splitPercent(10000, [
      { userId: 'you', percentBp: 5000 },
      { userId: 'u1', percentBp: 4000 },
    ]);
    expect(checkShares('percentage', 10000, bad).ok).toBe(false);
  });

  it('property: equal and percentage shares always sum exactly to the total', () => {
    let r = 12345;
    const rnd = (n: number) => ((r = (r * 1103515245 + 12345) % 2147483648), r % n);
    for (let i = 0; i < 3000; i++) {
      const total = 1 + rnd(5_000_000);
      const n = 1 + rnd(12);
      const ids = Array.from({ length: n }, (_, k) => `p${k}`);
      const eq = splitEqual(total, ids);
      expect(sum(eq.map((x) => x.amount))).toBe(total);
      expect(Math.max(...eq.map((x) => x.amount)) - Math.min(...eq.map((x) => x.amount))).toBeLessThanOrEqual(1);
      const pcts = equalPercents(n);
      expect(sum(pcts)).toBe(10000);
      // random percentages summing to 100%
      const cuts = Array.from({ length: n - 1 }, () => rnd(10001)).sort((a, b) => a - b);
      const bps = [...cuts, 10000].map((c, k) => c - (k ? cuts[k - 1] : 0));
      const ps = splitPercent(total, ids.map((userId, k) => ({ userId, percentBp: bps[k] })));
      expect(sum(ps.map((x) => x.amount))).toBe(total);
      ps.forEach((x, k) => expect(Math.abs(x.amount - (total * bps[k]) / 10000)).toBeLessThan(1));
    }
  });
});

describe('balances & settlements', () => {
  it('computes pairwise and net balances from payer and shares', () => {
    const e1 = exp('you', 10000, [['you', 3334], ['u1', 3333], ['u2', 3333]]);
    const e2 = exp('u1', 6000, [['you', 2000], ['u1', 2000], ['u3', 2000]]);
    const L = buildLedger([e1, e2], [], users.map((u) => u.id));
    expect(pairOutstanding(L, 'u1', 'you')).toBe(3333 - 2000);
    expect(pairOutstanding(L, 'you', 'u1')).toBe(-(3333 - 2000));
    expect(pairOutstanding(L, 'u2', 'you')).toBe(3333);
    expect(pairOutstanding(L, 'u3', 'u1')).toBe(2000);
    const you = L.totals.get('you')!;
    expect(you.paid).toBe(10000);
    expect(you.share).toBe(5334);
    expect(you.net).toBe(10000 - 5334);
    // Net balances always sum to zero.
    expect(sum([...L.totals.values()].map((t) => t.net))).toBe(0);
  });

  it('suggestions never change balances; only recorded payments do', () => {
    const e1 = exp('u1', 46700, [['you', 46700]]);
    const before = buildLedger([e1], []);
    const suggestions = directDebts(before);
    expect(suggestions).toEqual([{ from: 'you', to: 'u1', amount: 46700 }]);
    // Computing suggestions (or simplifying) again yields the same — nothing was consumed.
    expect(directDebts(buildLedger([e1], []))).toEqual(suggestions);
    simplifyDebts(before);
    expect(pairOutstanding(buildLedger([e1], []), 'you', 'u1')).toBe(46700);
  });

  it('partial and full payments reduce only the relevant obligation; voided ones are ignored', () => {
    const e1 = exp('u1', 46700, [['you', 46700]]);
    const e2 = exp('u2', 27800, [['you', 27800]]);
    const e3 = exp('you', 15000, [['u3', 15000]]);
    const partial = pay('you', 'u1', 20000);
    let L = buildLedger([e1, e2, e3], [partial]);
    expect(pairOutstanding(L, 'you', 'u1')).toBe(26700);
    expect(pairOutstanding(L, 'you', 'u2')).toBe(27800);
    expect(pairOutstanding(L, 'u3', 'you')).toBe(15000);
    L = buildLedger([e1, e2, e3], [partial, pay('you', 'u1', 26700), pay('u3', 'you', 999999, 'void')]);
    expect(pairOutstanding(L, 'you', 'u1')).toBe(0);
    expect(pairOutstanding(L, 'u3', 'you')).toBe(15000);
    const o = obligationsFor(directDebts(L), 'you');
    expect(o.pay).toEqual([{ from: 'you', to: 'u2', amount: 27800 }]);
    expect(o.receive).toEqual([{ from: 'u3', to: 'you', amount: 15000 }]);
    expect(L.totals.get('you')!.settledPaid).toBe(46700);
  });

  it('editing/deleting an expense recalculates balances while payments are preserved', () => {
    const e1 = exp('u1', 10000, [['you', 10000]]);
    const p = pay('you', 'u1', 10000);
    expect(pairOutstanding(buildLedger([e1], [p]), 'you', 'u1')).toBe(0);
    // Expense deleted: the real payment remains, so u1 now owes YOU the money back.
    expect(pairOutstanding(buildLedger([], [p]), 'u1', 'you')).toBe(10000);
    // Expense edited down to ₹60: u1 owes ₹40 back.
    const edited = { ...e1, amount: 6000, shares: [{ userId: 'you', amount: 6000 }] };
    expect(pairOutstanding(buildLedger([edited], [p]), 'u1', 'you')).toBe(4000);
  });

  it('simplified debts preserve every net balance and use fewer payments', () => {
    let r = 99;
    const rnd = (n: number) => ((r = (r * 1103515245 + 12345) % 2147483648), r % n);
    const ids = users.map((u) => u.id);
    for (let t = 0; t < 300; t++) {
      const list: Expense[] = [];
      for (let k = 0; k < 1 + rnd(15); k++) {
        const payer = ids[rnd(4)];
        const parts = ids.filter(() => rnd(2) === 0);
        if (!parts.length) parts.push(ids[0]);
        const total = 1 + rnd(100000);
        const sh = splitEqual(total, parts);
        list.push(exp(payer, total, sh.map((s) => [s.userId, s.amount])));
      }
      const pays = Array.from({ length: rnd(4) }, () => pay(ids[0], ids[1 + rnd(3)], 1 + rnd(5000)));
      const L = buildLedger(list, pays, ids);
      const simple = simplifyDebts(L);
      const direct = directDebts(L);
      for (const id of ids) {
        expect(netOf(simple, id)).toBe(L.totals.get(id)!.net);
        expect(netOf(direct, id)).toBe(L.totals.get(id)!.net);
      }
      expect(simple.length).toBeLessThanOrEqual(Math.max(ids.length - 1, 0));
      expect(simple.length).toBeLessThanOrEqual(direct.length);
    }
  });
});

describe('simplified settlement plan', () => {
  const ids = users.map((u) => u.id);
  const plan = (es: Expense[], ps: Settlement[] = []) => settlementPlan(buildLedger(es, ps, ids), ps);

  it('cancels mutual debts: U1 owes U2 ₹100, U2 owes U1 ₹50 → U1 → U2 ₹50 only', () => {
    const es = [exp('u2', 10000, [['u1', 10000]]), exp('u1', 5000, [['u2', 5000]])];
    expect(plan(es)).toEqual([{ from: 'u1', to: 'u2', amount: 5000 }]);
    expect(directDebts(buildLedger(es, []))).toEqual([{ from: 'u1', to: 'u2', amount: 5000 }]);
  });

  it('nets across everyone: a chain A→B→C collapses to A→C', () => {
    const es = [exp('u2', 3000, [['u1', 3000]]), exp('u3', 3000, [['u2', 3000]])];
    expect(plan(es)).toEqual([{ from: 'u1', to: 'u3', amount: 3000 }]);
  });

  it('partial payment along a suggestion reduces only that suggestion; others are untouched', () => {
    // Nets: you −100, u1 −30, u2 +80, u3 +50
    const es = [exp('u2', 8000, [['you', 8000]]), exp('u3', 5000, [['you', 2000], ['u1', 3000]])];
    const before = plan(es);
    expect(before).toHaveLength(3);
    const youToU2 = debtBetween(before, 'you', 'u2');
    expect(youToU2).toBeGreaterThan(0);
    const partial = pay('you', 'u2', 5000);
    const after = plan(es, [partial]);
    expect(debtBetween(after, 'you', 'u2')).toBe(youToU2 - 5000);
    for (const d of before) if (!(d.from === 'you' && d.to === 'u2')) expect(debtBetween(after, d.from, d.to)).toBe(d.amount);
    // Paying the rest settles that edge completely.
    const full = plan(es, [partial, pay('you', 'u2', youToU2 - 5000)]);
    expect(debtBetween(full, 'you', 'u2')).toBe(0);
    expect(full).toHaveLength(2);
  });

  it('overpayment flips into a refund; decimals stay exact', () => {
    const es = [exp('u1', 3333, [['you', 1111], ['u1', 1111], ['u2', 1111]])];
    expect(debtBetween(plan(es), 'you', 'u1')).toBe(1111);
    const after = plan(es, [pay('you', 'u1', 1500)]);
    expect(debtBetween(after, 'u1', 'you')).toBe(389);
    expect(debtBetween(after, 'u2', 'u1')).toBe(1111);
  });

  it('voided payments are ignored', () => {
    const es = [exp('u1', 10000, [['you', 10000]])];
    expect(plan(es, [pay('you', 'u1', 10000, 'void')])).toEqual([{ from: 'you', to: 'u1', amount: 10000 }]);
  });

  it('property: always preserves every net balance and never needs more than n−1 payments', () => {
    let r = 4242;
    const rnd = (n: number) => ((r = (r * 1103515245 + 12345) % 2147483648), r % n);
    for (let t = 0; t < 400; t++) {
      const list: Expense[] = [];
      for (let k = 0; k < 1 + rnd(12); k++) {
        const parts = ids.filter(() => rnd(2) === 0);
        if (!parts.length) parts.push(ids[rnd(4)]);
        const total = 1 + rnd(250000);
        list.push(exp(ids[rnd(4)], total, splitEqual(total, parts).map((s) => [s.userId, s.amount])));
      }
      const pays: Settlement[] = [];
      for (let k = 0; k < rnd(6); k++) {
        // Mix of payments along current suggestions (often partial) and arbitrary ones.
        const cur = plan(list, pays);
        if (cur.length && rnd(3) > 0) {
          const d = cur[rnd(cur.length)];
          pays.push(pay(d.from, d.to, 1 + rnd(d.amount + 500)));
        } else {
          const a = ids[rnd(4)];
          const b = ids.filter((x) => x !== a)[rnd(3)];
          pays.push(pay(a, b, 1 + rnd(20000)));
        }
      }
      const L = buildLedger(list, pays, ids);
      const p = settlementPlan(L, pays);
      for (const id of ids) expect(netOf(p, id)).toBe(L.totals.get(id)!.net);
      expect(p.length).toBeLessThanOrEqual(ids.length - 1);
      expect(p.every((d) => d.amount > 0 && d.from !== d.to)).toBe(true);
      // No mutual pairs remain.
      const seen = new Set(p.map((d) => `${d.from}>${d.to}`));
      expect(p.some((d) => seen.has(`${d.to}>${d.from}`))).toBe(false);
    }
  });
});

describe('filters & dates', () => {
  const now = new Date(2026, 9, 22, 12, 0); // Thu 22 Oct 2026
  const list = [
    exp('you', 5000, [['you', 2500], ['u1', 2500]], { title: 'Groceries', notes: 'milk and bread', date: '2026-10-22', splitMethod: 'equal' }),
    exp('u1', 12000, [['u1', 6000], ['u2', 6000]], { title: 'Pizza night', date: '2026-10-19', splitMethod: 'custom' }),
    exp('u2', 30000, [['you', 15000], ['u2', 15000]], { title: 'Electricity', date: '2026-09-15', splitMethod: 'percentage' }),
    exp('you', 800, [['you', 800]], { title: 'Tea', date: '2026-08-01', splitMethod: 'equal' }),
  ];
  const base: ExpenseFilter = { search: '', period: resolvePeriod('all'), payerId: '', participantId: '', method: '', sort: 'newest' };
  const titles = (f: Partial<ExpenseFilter>) => filterExpenses(list, userMap, { ...base, ...f }).map((e) => e.title);

  it('resolves periods (weeks start Monday)', () => {
    expect(resolvePeriod('today', undefined, now)).toMatchObject({ from: '2026-10-22', to: '2026-10-22' });
    expect(resolvePeriod('week', undefined, now)).toMatchObject({ from: '2026-10-19', to: '2026-10-25' });
    expect(resolvePeriod('month', undefined, now)).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
    expect(resolvePeriod('lastMonth', undefined, now)).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
    expect(resolvePeriod('custom', { from: '2026-10-05', to: '2026-10-01' }, now)).toMatchObject({ from: '2026-10-01', to: '2026-10-05' });
    expect(inPeriod('2026-10-01', resolvePeriod('month', undefined, now))).toBe(true);
    expect(lastWeeks(8, now)).toHaveLength(8);
    expect(lastWeeks(8, now)[7].from).toBe('2026-10-19');
    expect(lastMonths(6, now).map((b) => b.from)).toEqual(['2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01']);
  });

  it('filters by period, payer, participant, method and searches title/notes/names', () => {
    expect(titles({ period: resolvePeriod('today', undefined, now) })).toEqual(['Groceries']);
    expect(titles({ period: resolvePeriod('week', undefined, now) })).toEqual(['Groceries', 'Pizza night']);
    expect(titles({ period: resolvePeriod('lastMonth', undefined, now) })).toEqual(['Electricity']);
    expect(titles({ period: resolvePeriod('custom', { from: '2026-08-01', to: '2026-09-30' }, now) })).toEqual(['Electricity', 'Tea']);
    expect(titles({ payerId: 'you' })).toEqual(['Groceries', 'Tea']);
    expect(titles({ participantId: 'u2' })).toEqual(['Pizza night', 'Electricity']);
    expect(titles({ method: 'percentage' })).toEqual(['Electricity']);
    expect(titles({ search: 'MILK' })).toEqual(['Groceries']);
    expect(titles({ search: 'user 2' })).toEqual(['Pizza night', 'Electricity']);
    expect(titles({ search: 'nothing-matches' })).toEqual([]);
  });

  it('sorts newest, oldest, highest, lowest', () => {
    expect(titles({ sort: 'oldest' })).toEqual(['Tea', 'Electricity', 'Pizza night', 'Groceries']);
    expect(titles({ sort: 'highest' })).toEqual(['Electricity', 'Pizza night', 'Groceries', 'Tea']);
    expect(titles({ sort: 'lowest' })).toEqual(['Tea', 'Groceries', 'Pizza night', 'Electricity']);
  });
});

describe('misc', () => {
  it('names normalise case-insensitively', () => {
    expect(nameKey('  Rahul   K ')).toBe(nameKey('rahul k'));
    expect(cleanName('  a   b ')).toBe('a b');
  });
  it('generates unique v4 ids', () => {
    const ids = new Set(Array.from({ length: 5000 }, newId));
    expect(ids.size).toBe(5000);
    expect([...ids][0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('history: paybacks filter and Excel export', () => {
  const base: ExpenseFilter = { search: '', period: resolvePeriod('all'), payerId: '', participantId: '', method: '', sort: 'newest' };
  const p1 = { ...pay('you', 'u1', 5000), date: '2026-10-20', note: 'UPI' };
  const p2 = { ...pay('u2', 'you', 2500), date: '2026-09-02' };
  const p3 = { ...pay('u3', 'u1', 999, 'void'), date: '2026-10-21' };

  it('filters paybacks by dates, who paid, person and search', () => {
    const ids = (f: Partial<ExpenseFilter>) => filterPaybacks([p1, p2, p3], userMap, { ...base, ...f }).map((s) => s.id);
    expect(ids({})).toEqual([p1.id, p2.id, p3.id]);
    expect(ids({ period: resolvePeriod('custom', { from: '2026-10-01', to: '2026-10-31' }) })).toEqual([p1.id, p3.id]);
    expect(ids({ payerId: 'u2' })).toEqual([p2.id]);
    expect(ids({ participantId: 'u1' })).toEqual([p1.id, p3.id]);
    expect(ids({ search: 'upi' })).toEqual([p1.id]);
    expect(ids({ search: 'user 3' })).toEqual([p3.id]);
  });

  it('sorts bills and paybacks together', () => {
    const e = exp('you', 3000, [['you', 3000]], { date: '2026-10-21' });
    const all = sortHistory([{ kind: 'bill', e }, { kind: 'payback', s: p1 }, { kind: 'payback', s: p2 }], 'newest');
    expect(all.map((x) => x.kind)).toEqual(['bill', 'payback', 'payback']);
    const big = sortHistory([{ kind: 'bill', e }, { kind: 'payback', s: p1 }, { kind: 'payback', s: p2 }], 'highest');
    expect(big.map((x) => (x.kind === 'bill' ? x.e.amount : x.s.amount))).toEqual([5000, 3000, 2500]);
  });

  it('builds a real .xlsx with two sheets, numbers and totals', () => {
    const bills = [exp('you', 10000, [['you', 3334], ['u1', 3333], ['u2', 3333]], { title: 'Rent & <food>', splitMethod: 'equal' })];
    const bytes = buildXlsx(historySheets(bills, [p1, p3], userMap));
    const files = unzipSync(bytes);
    const text = (f: string) => strFromU8(files[f]);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']));
    expect(text('xl/workbook.xml')).toContain('<sheet name="Bills"');
    expect(text('xl/workbook.xml')).toContain('<sheet name="Paybacks"');
    const bill = text('xl/worksheets/sheet1.xml');
    expect(bill).toContain('Rent &amp; &lt;food&gt;'); // escaped safely
    expect(bill).toContain('<v>100</v>'); // amount as a number
    expect(bill).toContain('YOU: ₹33.34; User 1: ₹33.33; User 2: ₹33.33');
    const pb = text('xl/worksheets/sheet2.xml');
    expect(pb).toContain('<v>50</v>');
    expect(pb).toContain('Cancelled (₹9.99)');
    // Total row counts only the paid payback (₹50), not the cancelled one.
    expect(pb.match(/<v>50<\/v>/g)).toHaveLength(2);
    // An empty sheet explains why it is empty.
    const empty = strFromU8(unzipSync(buildXlsx(historySheets([], [], userMap)))['xl/worksheets/sheet2.xml']);
    expect(empty).toContain('No paybacks for the chosen filters.');
    expect(colName(0)).toBe('A');
    expect(colName(27)).toBe('AB');
  });
});
