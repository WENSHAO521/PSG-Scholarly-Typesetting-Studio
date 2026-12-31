import { useSyncExternalStore } from 'react';

/**
 * Interface theme. The page preview is paper and never changes with it.
 * Adapted from PSG Book Cover Studio, src/ui/theme.ts (AGPL-3.0-only, © 2026 Panorama Scholarly Group Limited).
 */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
const KEY = 'psgsts.theme';

function load(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

let current = load();
const listeners = new Set<() => void>();

export function applyTheme(theme: Theme = current) {
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
}

export function setTheme(theme: Theme) {
  current = theme;
  applyTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage may be blocked; the choice still holds for this session.
  }
  listeners.forEach((listener) => listener());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
