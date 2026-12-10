import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { ensureDefaultUser } from '../db/repo';
import { buildLedger, type Ledger } from '../lib/balances';
import { DEFAULT_USER_ID, type Expense, type Settlement, type User } from '../lib/types';

interface DataState {
  loading: boolean;
  error: string | null;
  users: User[];
  userMap: Map<string, User>;
  you: User | undefined;
  expenses: Expense[];
  settlements: Settlement[];
  /** Balances from all expenses + recorded payments; recomputed after every change. */
  ledger: Ledger;
  lastBackupAt: number | undefined;
}

const Ctx = createContext<DataState | null>(null);

export function useData(): DataState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData outside DataProvider');
  return c;
}

export function useUserName() {
  const { userMap } = useData();
  return (id: string) => userMap.get(id)?.name ?? 'Unknown';
}

/**
 * Live view of the whole database. Dexie's liveQuery re-runs these whenever a
 * write commits (in this tab or another), so every screen updates immediately.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ensureDefaultUser()
      .then(() => setReady(true))
      .catch((e) => {
        console.error(e);
        setError(
          'Could not open your saved data. If you are in a private (incognito) window, please open Hisaabio in a normal window.',
        );
      });
  }, []);

  const users = useLiveQuery(() => db.users.orderBy('createdAt').toArray(), []);
  const expenses = useLiveQuery(() => db.expenses.toArray(), []);
  const settlements = useLiveQuery(() => db.settlements.toArray(), []);
  const lastBackupAt = useLiveQuery(async () => (await db.meta.get('lastBackupAt'))?.value as number | undefined, []);

  const value = useMemo<DataState>(() => {
    const u = [...(users ?? [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt - b.createdAt);
    const e = expenses ?? [];
    const s = settlements ?? [];
    return {
      loading: !ready || !users || !expenses || !settlements,
      error,
      users: u,
      userMap: new Map(u.map((x) => [x.id, x])),
      you: u.find((x) => x.id === DEFAULT_USER_ID) ?? u.find((x) => x.isDefault),
      expenses: e,
      settlements: s,
      ledger: buildLedger(e, s, u.map((x) => x.id)),
      lastBackupAt,
    };
  }, [ready, error, users, expenses, settlements, lastBackupAt]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
