import { createContext, createElement, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'hs-theme';

function read(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

function systemDark() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

function apply(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
  const dark = pref === 'dark' || (pref === 'system' && systemDark());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0d18' : '#f5f6fb');
}

/** Theme preference (a per-device convenience, so localStorage is fine here). */
function useThemeState() {
  const [pref, setPref] = useState<ThemePref>(read);
  const [isDark, setIsDark] = useState(() => pref === 'dark' || (pref === 'system' && systemDark()));

  useEffect(() => {
    apply(pref);
    setIsDark(pref === 'dark' || (pref === 'system' && systemDark()));
    if (pref !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => {
      apply('system');
      setIsDark(mq.matches);
    };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [pref]);

  const set = useCallback((p: ThemePref) => {
    try {
      if (p === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, p);
    } catch {
      /* storage blocked: theme still applies for this session */
    }
    setPref(p);
  }, []);

  const toggle = useCallback(() => set(isDark ? 'light' : 'dark'), [isDark, set]);
  return { pref, isDark, set, toggle };
}

type ThemeApi = ReturnType<typeof useThemeState>;
const ThemeCtx = createContext<ThemeApi | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  return createElement(ThemeCtx.Provider, { value: useThemeState() }, children);
}

export function useTheme(): ThemeApi {
  const c = useContext(ThemeCtx);
  if (!c) throw new Error('useTheme outside ThemeProvider');
  return c;
}
