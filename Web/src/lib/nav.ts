import type { NavigateFunction } from 'react-router-dom';

/** Go back within the app, or to `fallback` when the page was opened directly. */
export function goBack(navigate: NavigateFunction, fallback = '/'): void {
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  if (idx > 0) navigate(-1);
  else navigate(fallback, { replace: true });
}
