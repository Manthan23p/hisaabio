import { nameKey } from './names';
import { DEFAULT_USER_ID, type ActivityEntry, type Expense, type Settlement, type User } from './types';
import { expenseProblems, settlementProblems, userProblems } from './validate';

export const BACKUP_FORMAT = 'hostelsplit-backup';
export const BACKUP_VERSION = 1;

export interface BackupData {
  users: User[];
  expenses: Expense[];
  settlements: Settlement[];
  activity: ActivityEntry[];
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  app: string;
  exportedAt: string;
  counts: { users: number; expenses: number; settlements: number };
  data: BackupData;
}

export function makeBackup(data: BackupData, now = new Date()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'Hisaabio',
    exportedAt: now.toISOString(),
    counts: { users: data.users.length, expenses: data.expenses.length, settlements: data.settlements.length },
    data,
  };
}

export type BackupValidation =
  | { ok: true; data: BackupData; exportedAt: string; summary: { users: number; expenses: number; settlements: number; voided: number } }
  | { ok: false; errors: string[] };

const MAX_ERRORS = 8;

/**
 * Thoroughly validate an imported backup before anything is written: structure,
 * every record, referential integrity, share totals, unique IDs and unique names.
 */
export function validateBackup(raw: unknown): BackupValidation {
  const errors: string[] = [];
  const add = (m: string) => {
    if (errors.length < MAX_ERRORS) errors.push(m);
  };
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['This is not a Hisaabio backup file.'] };
  const f = raw as Partial<BackupFile>;
  if (f.format !== BACKUP_FORMAT) return { ok: false, errors: ['This is not a Hisaabio backup file.'] };
  if (typeof f.version !== 'number' || f.version > BACKUP_VERSION) {
    return { ok: false, errors: ['This backup was made by a newer Hisaabio. Please update the app.'] };
  }
  const d = f.data as Partial<BackupData> | undefined;
  if (!d || !Array.isArray(d.users) || !Array.isArray(d.expenses) || !Array.isArray(d.settlements)) {
    return { ok: false, errors: ['This backup file is incomplete.'] };
  }
  const activity = Array.isArray(d.activity) ? d.activity : [];

  const userIds = new Set<string>();
  const keys = new Set<string>();
  let defaults = 0;
  d.users.forEach((u, i) => {
    const probs = userProblems(u);
    if (probs.length) add(`User #${i + 1}: ${probs.join(', ')}.`);
    if (u && typeof u.id === 'string') {
      if (userIds.has(u.id)) add(`Duplicate user ID "${u.id}".`);
      userIds.add(u.id);
    }
    if (u && typeof u.name === 'string') {
      const k = nameKey(u.name);
      if (keys.has(k)) add(`Duplicate user name "${u.name}".`);
      keys.add(k);
      if (u.nameKey !== k) add(`User "${u.name}" has an inconsistent name key.`);
    }
    if (u?.isDefault) defaults++;
  });
  if (defaults !== 1 || !userIds.has(DEFAULT_USER_ID)) add('Backup must contain exactly one default "YOU" user.');

  const expenseIds = new Set<string>();
  d.expenses.forEach((e, i) => {
    const probs = expenseProblems(e, userIds);
    if (probs.length) add(`Expense #${i + 1}${e && typeof e.title === 'string' ? ` ("${e.title}")` : ''}: ${probs.join(', ')}.`);
    if (e && typeof e.id === 'string') {
      if (expenseIds.has(e.id)) add(`Duplicate expense ID "${e.id}".`);
      expenseIds.add(e.id);
    }
  });

  const settlementIds = new Set<string>();
  d.settlements.forEach((s, i) => {
    const probs = settlementProblems(s, userIds);
    if (probs.length) add(`Payment #${i + 1}: ${probs.join(', ')}.`);
    if (s && typeof s.id === 'string') {
      if (settlementIds.has(s.id)) add(`Duplicate payment ID "${s.id}".`);
      settlementIds.add(s.id);
    }
  });

  const cleanActivity = activity.filter(
    (a): a is ActivityEntry => !!a && typeof a.id === 'string' && typeof a.ts === 'number' && typeof a.type === 'string' && typeof a.summary === 'string',
  );

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    exportedAt: typeof f.exportedAt === 'string' ? f.exportedAt : '',
    data: { users: d.users, expenses: d.expenses, settlements: d.settlements, activity: cleanActivity },
    summary: {
      users: d.users.length,
      expenses: d.expenses.length,
      settlements: d.settlements.filter((s) => s.status === 'recorded').length,
      voided: d.settlements.filter((s) => s.status === 'void').length,
    },
  };
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `hisaabio-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}
