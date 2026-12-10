import { useCallback, useState } from 'react';

/**
 * Dialog state that keeps its last payload while the close animation plays.
 * `key` changes on every open so the dialog's internal state starts fresh.
 */
export function useDialog<T>() {
  const [state, setState] = useState<{ open: boolean; data: T | null; key: number }>({ open: false, data: null, key: 0 });
  const show = useCallback((data: T) => setState((s) => ({ open: true, data, key: s.key + 1 })), []);
  const hide = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  return { ...state, show, hide };
}
