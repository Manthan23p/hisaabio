import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import {
  addUser,
  clearAllData,
  deleteExpense,
  deleteUser,
  DuplicateUserError,
  ensureDefaultUser,
  exportBackup,
  findRecentSimilarSettlement,
  importBackup,
  recordSettlement,
  renameUser,
  saveExpense,
  setSettlementVoid,
  updateSettlement,
  type ExpenseInput,
} from '../src/db/repo';
import { validateBackup } from '../src/lib/backup';
import { buildLedger, pairOutstanding } from '../src/lib/balances';
import { newId } from '../src/lib/ids';
import { orderParticipants, splitEqual } from '../src/lib/split';
import { HostelSplitDB } from '../src/db/db';

async function reset() {
  await db.delete();
  await db.open();
  await ensureDefaultUser();
}

function equalExpense(payerId: string, amount: number, ids: string[], title = 'Dinner'): ExpenseInput {
  return {
    id: newId(),
    title,
    notes: '',
    amount,
    date: '2026-10-20',
    time: '20:30',
    payerId,
    splitMethod: 'equal',
    shares: splitEqual(amount, orderParticipants(ids, payerId)),
  };
}

async function ledger() {
  return buildLedger(await db.expenses.toArray(), await db.settlements.toArray());
}

describe('database', () => {
  beforeEach(reset);

  it('first launch creates exactly one default YOU user, idempotently', async () => {
    await Promise.all([ensureDefaultUser(), ensureDefaultUser(), ensureDefaultUser()]);
    const users = await db.users.toArray();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ id: 'you', name: 'YOU', isDefault: true });
  });

  it('adds users with stable unique IDs and rejects case-insensitive duplicates', async () => {
    const a = await addUser('User 1');
    const b = await addUser('  user   2 ');
    expect(a.id).not.toBe(b.id);
    expect(b.name).toBe('user 2');
    await expect(addUser('USER 1')).rejects.toBeInstanceOf(DuplicateUserError);
    try {
      await addUser('user 1');
    } catch (e) {
      expect((e as DuplicateUserError).existing.id).toBe(a.id);
    }
    await expect(addUser('you')).rejects.toBeInstanceOf(DuplicateUserError);
    // Rename keeps the ID and does not touch expenses.
    await saveExpense(equalExpense('you', 10000, ['you', a.id]), 'create');
    const renamed = await renameUser(a.id, 'Rahul');
    expect(renamed.id).toBe(a.id);
    const e = (await db.expenses.toArray())[0];
    expect(e.participantIds).toContain(a.id);
    await expect(renameUser(a.id, 'USER 2')).rejects.toBeInstanceOf(DuplicateUserError);
    // Can't delete a user who has records; can delete an unused one.
    await expect(deleteUser(a.id)).rejects.toThrow(/can't be deleted/);
    await deleteUser(b.id);
    expect(await db.users.get(b.id)).toBeUndefined();
    await expect(deleteUser('you')).rejects.toThrow();
  });

  it('saves expenses idempotently, edits, deletes and recalculates balances', async () => {
    const u1 = await addUser('User 1');
    const u2 = await addUser('User 2');
    const input = equalExpense('you', 10000, ['you', u1.id, u2.id]);
    const [r1, r2] = await Promise.all([saveExpense(input, 'create'), saveExpense(input, 'create')]);
    expect([r1.duplicate, r2.duplicate].sort()).toEqual([false, true]);
    expect(await db.expenses.count()).toBe(1);
    const saved = (await db.expenses.get(input.id))!;
    expect(saved.shares.map((s) => s.amount)).toEqual([3334, 3333, 3333]);
    expect(pairOutstanding(await ledger(), u1.id, 'you')).toBe(3333);

    await saveExpense({ ...input, splitMethod: 'custom', shares: [{ userId: 'you', amount: 2000 }, { userId: u1.id, amount: 4000 }, { userId: u2.id, amount: 4000 }] }, 'update');
    expect(pairOutstanding(await ledger(), u1.id, 'you')).toBe(4000);
    expect((await db.expenses.get(input.id))!.createdAt).toBe(saved.createdAt);

    await expect(saveExpense({ ...input, shares: [{ userId: 'you', amount: 1 }] }, 'update')).rejects.toThrow();
    await expect(saveExpense({ ...equalExpense('you', 100, ['you']), payerId: 'ghost' }, 'create')).rejects.toThrow();

    await deleteExpense(input.id);
    expect(await db.expenses.count()).toBe(0);
    expect(pairOutstanding(await ledger(), u1.id, 'you')).toBe(0);
    const del = await db.activity.where('type').equals('expense_deleted').first();
    expect((del!.snapshot as { id: string }).id).toBe(input.id);
  });

  it('records settlements: partial, full, idempotent on repeated clicks, correctable, voidable', async () => {
    const u1 = await addUser('User 1');
    await saveExpense({ ...equalExpense(u1.id, 46700, ['you']), title: 'Mess fees' }, 'create');
    expect(pairOutstanding(await ledger(), 'you', u1.id)).toBe(46700);

    const id = newId();
    const input = { id, fromId: 'you', toId: u1.id, amount: 20000, date: '2026-10-21', time: '09:00', note: 'UPI' };
    const results = await Promise.all([recordSettlement(input), recordSettlement(input), recordSettlement(input)]);
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(await db.settlements.count()).toBe(1);
    expect(pairOutstanding(await ledger(), 'you', u1.id)).toBe(26700);
    expect(await findRecentSimilarSettlement('you', u1.id, 20000)).toBeDefined();
    expect(await findRecentSimilarSettlement('you', u1.id, 20001)).toBeUndefined();

    await updateSettlement({ ...input, amount: 25000 });
    expect(pairOutstanding(await ledger(), 'you', u1.id)).toBe(21700);

    await setSettlementVoid(id, true);
    expect(pairOutstanding(await ledger(), 'you', u1.id)).toBe(46700);
    expect((await db.settlements.get(id))!.status).toBe('void');
    await setSettlementVoid(id, false);
    expect(pairOutstanding(await ledger(), 'you', u1.id)).toBe(21700);

    await recordSettlement({ ...input, id: newId(), amount: 21700 });
    expect(pairOutstanding(await ledger(), 'you', u1.id)).toBe(0);
    // Original expense is untouched by payments.
    expect((await db.expenses.toArray())[0].amount).toBe(46700);

    await expect(recordSettlement({ ...input, id: newId(), toId: 'you' })).rejects.toThrow();
    await expect(recordSettlement({ ...input, id: newId(), amount: 0 })).rejects.toThrow();
  });

  it('export → clear → import restores users, expenses, shares and payments exactly', async () => {
    const u1 = await addUser('User 1');
    const u2 = await addUser('User 2');
    await saveExpense(equalExpense('you', 10000, ['you', u1.id, u2.id]), 'create');
    await saveExpense({ ...equalExpense(u2.id, 99999, ['you', u2.id]), splitMethod: 'percentage', shares: [{ userId: u2.id, amount: 50000, percentBp: 5000 }, { userId: 'you', amount: 49999, percentBp: 5000 }] }, 'create');
    await recordSettlement({ id: newId(), fromId: u1.id, toId: 'you', amount: 1000, date: '2026-10-21', time: '', note: '' });
    const before = await exportBackup();
    const json = JSON.parse(JSON.stringify(before));

    await clearAllData();
    expect(await db.users.count()).toBe(1);
    expect(await db.expenses.count()).toBe(0);

    const v = validateBackup(json);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.summary).toMatchObject({ users: 3, expenses: 2, settlements: 1 });
    await importBackup(v.data, 'test');
    const after = await exportBackup();
    const strip = (b: typeof before) => ({ users: b.data.users, expenses: b.data.expenses, settlements: b.data.settlements });
    const sortById = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
    expect(sortById(strip(after).users)).toEqual(sortById(strip(before).users));
    expect(sortById(strip(after).expenses)).toEqual(sortById(strip(before).expenses));
    expect(sortById(strip(after).settlements)).toEqual(sortById(strip(before).settlements));
  });

  it('rejects invalid or tampered backups without touching data', async () => {
    const u1 = await addUser('User 1');
    await saveExpense(equalExpense('you', 10000, ['you', u1.id]), 'create');
    const good = JSON.parse(JSON.stringify(await exportBackup()));
    expect(validateBackup({ hello: 1 }).ok).toBe(false);
    expect(validateBackup(null).ok).toBe(false);
    expect(validateBackup({ ...good, version: 99 }).ok).toBe(false);
    const badShares = structuredClone(good);
    badShares.data.expenses[0].shares[0].amount += 1;
    const r1 = validateBackup(badShares);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.errors.join(' ')).toMatch(/add up/);
    const orphan = structuredClone(good);
    orphan.data.expenses[0].payerId = 'nobody';
    expect(validateBackup(orphan).ok).toBe(false);
    const dupName = structuredClone(good);
    dupName.data.users.push({ ...dupName.data.users[1], id: 'other', name: 'USER 1', nameKey: 'user 1' });
    expect(validateBackup(dupName).ok).toBe(false);
    const noYou = structuredClone(good);
    noYou.data.users = noYou.data.users.filter((u: { isDefault: boolean }) => !u.isDefault);
    expect(validateBackup(noYou).ok).toBe(false);
    expect(await db.expenses.count()).toBe(1);
  });

  it('data persists across database reconnects (like a browser restart)', async () => {
    const u1 = await addUser('Persisted');
    await saveExpense(equalExpense('you', 5000, ['you', u1.id]), 'create');
    db.close();
    const again = new HostelSplitDB();
    await again.open();
    expect(await again.users.count()).toBe(2);
    expect(await again.expenses.count()).toBe(1);
    again.close();
    await db.open();
  });
});
