import type { Share, SplitMethod } from './split';
export type { Share, SplitMethod };

export interface User {
  /** Permanent internal ID. Never changes, even when the name is edited. */
  id: string;
  name: string;
  /** Normalised lowercase name used for case-insensitive duplicate checks (unique index). */
  nameKey: string;
  /** True only for the built-in "YOU" profile. */
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Expense {
  id: string;
  title: string;
  notes: string;
  /** Total in paise. */
  amount: number;
  /** Local date YYYY-MM-DD. */
  date: string;
  /** Optional local time HH:mm ('' when not set). */
  time: string;
  payerId: string;
  splitMethod: SplitMethod;
  /** Shares in paise; always sum exactly to `amount`. */
  shares: Share[];
  /** Denormalised from shares for indexed participant filtering. */
  participantIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type SettlementStatus = 'recorded' | 'void';

/** A payment that actually happened: `fromId` paid `toId`. */
export interface Settlement {
  id: string;
  fromId: string;
  toId: string;
  amount: number;
  date: string;
  time: string;
  note: string;
  status: SettlementStatus;
  createdAt: number;
  updatedAt: number;
  voidedAt?: number;
}

export type ActivityType =
  | 'user_added'
  | 'user_renamed'
  | 'user_deleted'
  | 'expense_created'
  | 'expense_updated'
  | 'expense_deleted'
  | 'settlement_recorded'
  | 'settlement_updated'
  | 'settlement_voided'
  | 'settlement_restored'
  | 'backup_imported'
  | 'data_cleared';

/** Append-only audit trail. Edited/deleted records keep a snapshot of their previous state here. */
export interface ActivityEntry {
  id: string;
  ts: number;
  type: ActivityType;
  summary: string;
  entityId?: string;
  snapshot?: unknown;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}

export const DEFAULT_USER_ID = 'you';
export const DEFAULT_USER_NAME = 'YOU';
