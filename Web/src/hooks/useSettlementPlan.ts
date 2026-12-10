import { useMemo } from 'react';
import { settlementPlan, type Debt } from '../lib/balances';
import { useData } from './useData';

/**
 * Who needs to pay whom, using the fewest payments: money owed both ways cancels out
 * and balances are netted across everyone. Recomputed whenever data changes.
 */
export function useDebts(): { debts: Debt[] } {
  const { ledger, settlements } = useData();
  const debts = useMemo(() => settlementPlan(ledger, settlements), [ledger, settlements]);
  return { debts };
}
