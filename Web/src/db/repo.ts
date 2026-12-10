import Dexie from 'dexie';
import { db } from './db';
import { makeBackup, type BackupData, type BackupFile } from '../lib/backup';
import { formatINR } from '../lib/money';
import { cleanName, nameKey, validateName } from '../lib/names';
import { newId } from '../lib/ids';
import { checkShares, type Share, type SplitMethod } from '../lib/split';
import { expenseProblems, settlementProblems } from '../lib/validate';
import {
  DEFAULT_USER_ID,
  DEFAULT_USER_NAME,
  type ActivityEntry,
  type ActivityType,
  type Expense,
  type Settlement,
  type User,
} from '../lib/types';

export class AppError extends Error {}

export class DuplicateUserError extends AppError {
  constructor(public existing: User) {
    super(`"${existing.name}" is already added.`);
  }
}

function log(type: ActivityType, summary: string, entityId?: string, snapshot?: unknown): Promise<string> {
  const entry: ActivityEntry = { id: newId(), ts: Date.now(), type, summary, entityId };
  if (snapshot !== undefined) entry.snapshot = snapshot;
  return db.activity.add(entry);
}

async function userName(id: string): Promise<string> {
  return (await db.users.get(id))?.name ?? 'Unknown';
}

/* ------------------------------------------------------------------ users */

/** Idempotently create the built-in YOU profile (safe to call on every launch). */
export async function ensureDefaultUser(): Promise<void> {
  await db.transaction('rw', db.users, async () => {
    if (await db.users.get(DEFAULT_USER_ID)) return;
    const now = Date.now();
    let name = DEFAULT_USER_NAME;
    // Extremely unlikely: someone else already named "YOU" (e.g. after a manual DB edit).
    if (await db.users.where('nameKey').equals(nameKey(name)).first()) name = 'YOU (me)';
    await db.users.add({ id: DEFAULT_USER_ID, name, nameKey: nameKey(name), isDefault: true, createdAt: now, updatedAt: now });
  });
}

export async function findUserByName(name: string): Promise<User | undefined> {
  return db.users.where('nameKey').equals(nameKey(name)).first();
}

export async function addUser(rawName: string): Promise<User> {
  const err = validateName(rawName);
  if (err) throw new AppError(err);
  const name = cleanName(rawName);
  return db.transaction('rw', db.users, db.activity, async () => {
    const existing = await findUserByName(name);
    if (existing) throw new DuplicateUserError(existing);
    const now = Date.now();
    const user: User = { id: newId(), name, nameKey: nameKey(name), isDefault: false, createdAt: now, updatedAt: now };
    await db.users.add(user);
    await log('user_added', `Added ${name}`, user.id);
    return user;
  });
}

/** Renames only touch the user row; expenses reference users by permanent ID, so history is unaffected. */
export async function renameUser(id: string, rawName: string): Promise<User> {
  const err = validateName(rawName);
  if (err) throw new AppError(err);
  const name = cleanName(rawName);
  return db.transaction('rw', db.users, db.activity, async () => {
    const user = await db.users.get(id);
    if (!user) throw new AppError('Person not found.');
    const existing = await findUserByName(name);
    if (existing && existing.id !== id) throw new DuplicateUserError(existing);
    if (user.name === name) return user;
    const updated: User = { ...user, name, nameKey: nameKey(name), updatedAt: Date.now() };
    await db.users.put(updated);
    await log('user_renamed', `Renamed ${user.name} to ${name}`, id, user);
    return updated;
  });
}

export async function userUsage(id: string): Promise<{ expenses: number; settlements: number }> {
  const [paid, part, from, to] = await Promise.all([
    db.expenses.where('payerId').equals(id).primaryKeys(),
    db.expenses.where('participantIds').equals(id).primaryKeys(),
    db.settlements.where('fromId').equals(id).count(),
    db.settlements.where('toId').equals(id).count(),
  ]);
  return { expenses: new Set([...paid, ...part]).size, settlements: from + to };
}

/** Users can only be deleted when no expense or payment references them. */
export async function deleteUser(id: string): Promise<void> {
  await db.transaction('rw', db.users, db.expenses, db.settlements, db.activity, async () => {
    const user = await db.users.get(id);
    if (!user) return;
    if (user.isDefault) throw new AppError('YOU cannot be deleted.');
    const usage = await userUsage(id);
    if (usage.expenses || usage.settlements) {
      throw new AppError(`${user.name} is in ${usage.expenses} expense(s) and ${usage.settlements} payment(s), so they can't be deleted.`);
    }
    await db.users.delete(id);
    await log('user_deleted', `Deleted ${user.name}`, id, user);
  });
}

/* --------------------------------------------------------------- expenses */

export interface ExpenseInput {
  id: string;
  title: string;
  notes: string;
  amount: number;
  date: string;
  time: string;
  payerId: string;
  splitMethod: SplitMethod;
  shares: Share[];
}

/**
 * Create or update an expense atomically. The ID is generated when the form opens,
 * so a repeated submit of a new expense never creates a duplicate.
 */
export async function saveExpense(input: ExpenseInput, mode: 'create' | 'update'): Promise<{ expense: Expense; duplicate: boolean }> {
  return db.transaction('rw', db.expenses, db.users, db.activity, async () => {
    const userIds = new Set(await db.users.toCollection().primaryKeys());
    const existing = await db.expenses.get(input.id);
    if (mode === 'create' && existing) return { expense: existing, duplicate: true };
    if (mode === 'update' && !existing) throw new AppError('This expense no longer exists.');

    const now = Date.now();
    const expense: Expense = {
      id: input.id,
      title: input.title.trim(),
      notes: input.notes.trim(),
      amount: input.amount,
      date: input.date,
      time: input.time,
      payerId: input.payerId,
      splitMethod: input.splitMethod,
      shares: input.shares.map((s) => (input.splitMethod === 'percentage' ? { userId: s.userId, amount: s.amount, percentBp: s.percentBp ?? 0 } : { userId: s.userId, amount: s.amount })),
      participantIds: input.shares.map((s) => s.userId),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const check = checkShares(expense.splitMethod, expense.amount, expense.shares);
    if (!check.ok) throw new AppError(check.error);
    const probs = expenseProblems(expense, userIds);
    if (probs.length) throw new AppError(`Cannot save expense: ${probs.join(', ')}.`);

    await db.expenses.put(expense);
    if (existing) await log('expense_updated', `Edited "${expense.title}" (${formatINR(expense.amount)})`, expense.id, existing);
    else await log('expense_created', `Added "${expense.title}" (${formatINR(expense.amount)}) paid by ${await userName(expense.payerId)}`, expense.id);
    return { expense, duplicate: false };
  });
}

/** Deletes the expense; a full snapshot is kept in the activity log. Recorded payments are never touched. */
export async function deleteExpense(id: string): Promise<void> {
  await db.transaction('rw', db.expenses, db.activity, async () => {
    const e = await db.expenses.get(id);
    if (!e) return;
    await db.expenses.delete(id);
    await log('expense_deleted', `Deleted "${e.title}" (${formatINR(e.amount)})`, id, e);
  });
}

/* ------------------------------------------------------------ settlements */

export interface SettlementInput {
  id: string;
  fromId: string;
  toId: string;
  amount: number;
  date: string;
  time: string;
  note: string;
}

/**
 * Record an actual payment. Idempotent per ID: the dialog generates the ID once,
 * so double-clicks or retries can never store the same payment twice.
 */
export async function recordSettlement(input: SettlementInput): Promise<{ settlement: Settlement; duplicate: boolean }> {
  return db.transaction('rw', db.settlements, db.users, db.activity, async () => {
    const existing = await db.settlements.get(input.id);
    if (existing) return { settlement: existing, duplicate: true };
    const userIds = new Set(await db.users.toCollection().primaryKeys());
    const now = Date.now();
    const s: Settlement = { ...input, note: input.note.trim(), status: 'recorded', createdAt: now, updatedAt: now };
    const probs = settlementProblems(s, userIds);
    if (probs.length) throw new AppError(`Cannot record payment: ${probs.join(', ')}.`);
    await db.settlements.add(s);
    await log('settlement_recorded', `${await userName(s.fromId)} paid ${await userName(s.toId)} ${formatINR(s.amount)}`, s.id);
    return { settlement: s, duplicate: false };
  });
}

/** Correct a wrongly recorded payment. The previous version is kept in the activity log. */
export async function updateSettlement(input: SettlementInput): Promise<Settlement> {
  return db.transaction('rw', db.settlements, db.users, db.activity, async () => {
    const existing = await db.settlements.get(input.id);
    if (!existing) throw new AppError('This payment no longer exists.');
    const userIds = new Set(await db.users.toCollection().primaryKeys());
    const s: Settlement = { ...existing, ...input, note: input.note.trim(), updatedAt: Date.now() };
    const probs = settlementProblems(s, userIds);
    if (probs.length) throw new AppError(`Cannot save payment: ${probs.join(', ')}.`);
    await db.settlements.put(s);
    await log('settlement_updated', `Changed payment: ${await userName(s.fromId)} → ${await userName(s.toId)} ${formatINR(s.amount)}`, s.id, existing);
    return s;
  });
}

/** Voided payments stay in history (struck through) but no longer affect balances. */
export async function setSettlementVoid(id: string, voided: boolean): Promise<void> {
  await db.transaction('rw', db.settlements, db.users, db.activity, async () => {
    const s = await db.settlements.get(id);
    if (!s) throw new AppError('This payment no longer exists.');
    const now = Date.now();
    const next: Settlement = voided ? { ...s, status: 'void', voidedAt: now, updatedAt: now } : { ...s, status: 'recorded', voidedAt: undefined, updatedAt: now };
    await db.settlements.put(next);
    const desc = `${await userName(s.fromId)} → ${await userName(s.toId)} ${formatINR(s.amount)}`;
    await log(voided ? 'settlement_voided' : 'settlement_restored', `${voided ? 'Cancelled' : 'Counted again'} payment: ${desc}`, id, s);
  });
}

/** Look for an identical payment recorded very recently, to warn about accidental duplicates. */
export async function findRecentSimilarSettlement(fromId: string, toId: string, amount: number, withinMs = 10 * 60 * 1000): Promise<Settlement | undefined> {
  const since = Date.now() - withinMs;
  return db.settlements
    .where('createdAt')
    .above(since)
    .filter((s) => s.status === 'recorded' && s.fromId === fromId && s.toId === toId && s.amount === amount)
    .first();
}

/* ------------------------------------------------------------------- meta */

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

/* ------------------------------------------------------- backup & restore */

export async function exportBackup(): Promise<BackupFile> {
  const data = await db.transaction('r', db.users, db.expenses, db.settlements, db.activity, async () => ({
    users: await db.users.toArray(),
    expenses: await db.expenses.toArray(),
    settlements: await db.settlements.toArray(),
    activity: await db.activity.orderBy('ts').toArray(),
  }));
  return makeBackup(data);
}

export async function markBackedUp(): Promise<void> {
  await setMeta('lastBackupAt', Date.now());
}

/** Replace everything with a validated backup in one atomic transaction (all or nothing). */
export async function importBackup(data: BackupData, sourceLabel: string): Promise<void> {
  await db.transaction('rw', [db.users, db.expenses, db.settlements, db.activity, db.meta], async () => {
    await Promise.all([db.users.clear(), db.expenses.clear(), db.settlements.clear(), db.activity.clear()]);
    // The data just came from a backup file, so it is backed up.
    await db.meta.put({ key: 'lastBackupAt', value: Date.now() });
    await db.users.bulkAdd(data.users);
    await db.expenses.bulkAdd(data.expenses);
    await db.settlements.bulkAdd(data.settlements);
    await db.activity.bulkAdd(data.activity);
    await log('backup_imported', `Loaded backup ${sourceLabel}: ${data.users.length} people, ${data.expenses.length} expenses, ${data.settlements.length} payments`);
  });
}

export async function clearAllData(): Promise<void> {
  await db.transaction('rw', [db.users, db.expenses, db.settlements, db.activity, db.meta], async () => {
    await Promise.all([db.users.clear(), db.expenses.clear(), db.settlements.clear(), db.activity.clear(), db.meta.clear()]);
    await log('data_cleared', 'All data was deleted');
  });
  await ensureDefaultUser();
}

export function isConstraintError(e: unknown): boolean {
  return e instanceof Dexie.ConstraintError || (e as { name?: string })?.name === 'ConstraintError';
}
