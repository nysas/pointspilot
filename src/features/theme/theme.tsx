/** Dark mode follows the system preference by default (FR-11); the menu offers a manual override. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMediaQuery } from '../../lib/hooks';
import { storage } from '../../lib/storage';

export type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeApi {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  setMode: (m: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeApi | null>(null);
export const THEME_KEY = 'pp.theme';

const readMode = (): ThemeMode =>
  storage.get(THEME_KEY, (v) => (v === 'light' || v === 'dark' || v === 'system' ? v : null)) ?? 'system';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(readMode);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const resolved: 'light' | 'dark' = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', resolved === 'dark' ? '#061a1c' : '#eef8f1');
    storage.set(THEME_KEY, mode);
  }, [resolved, mode]);

  const value = useMemo<ThemeApi>(() => ({ mode, resolved, setMode }), [mode, resolved]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeApi {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
