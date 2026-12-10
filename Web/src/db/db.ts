import Dexie, { type Table } from 'dexie';
import type { ActivityEntry, Expense, MetaEntry, Settlement, User } from '../lib/types';

/**
 * IndexedDB schema (via Dexie). Primary keys are stable string IDs.
 * - users.nameKey is a unique index, so case-insensitive duplicate names are
 *   rejected by the database itself, not just the UI.
 * - expenses.*participantIds is a multi-entry index for participant filtering.
 */
export class HostelSplitDB extends Dexie {
  users!: Table<User, string>;
  expenses!: Table<Expense, string>;
  settlements!: Table<Settlement, string>;
  activity!: Table<ActivityEntry, string>;
  meta!: Table<MetaEntry, string>;

  constructor(name = 'hostelsplit') {
    super(name);
    this.version(1).stores({
      users: 'id, &nameKey, createdAt',
      expenses: 'id, date, payerId, *participantIds, splitMethod, amount, createdAt',
      settlements: 'id, fromId, toId, date, status, createdAt',
      activity: 'id, ts, type',
      meta: 'key',
    });
  }
}

export const db = new HostelSplitDB();
