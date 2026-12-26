import * as React from 'react';

export type ThemePref = 'light' | 'dark' | 'system';
const isPref = (v: unknown): v is ThemePref => v === 'light' || v === 'dark' || v === 'system';
const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

export interface ThemeState {
  pref: ThemePref;
  /** What is actually showing. */
  resolved: 'light' | 'dark';
  setPref: (p: ThemePref) => void;
}

/** Light, dark or like the device. Light unless somebody chooses otherwise: sites and site offices are bright. `KEY` is where the choice is kept. */
export function createTheme(KEY: string) {
  function readThemePref(): ThemePref {
    try {
      const v = window.localStorage.getItem(KEY);
      return isPref(v) ? v : 'light';
    } catch {
      return 'light';
    }
  }

  /** The kit's tokens switch on data-theme; "system" follows prefers-color-scheme in CSS. Call before first render to avoid a flash. */
  function applyTheme(pref: ThemePref) {
    document.documentElement.dataset.theme = pref;
    // The bar of the phone around the page takes the colour of the page.
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--barrow-color-surface-page').trim());
  }

  const resolveTheme = (pref: ThemePref): 'light' | 'dark' => (pref === 'system' ? (prefersDark() ? 'dark' : 'light') : pref);

  const ThemeContext = React.createContext<ThemeState>({ pref: 'system', resolved: 'light', setPref: () => undefined });
  const useTheme = () => React.useContext(ThemeContext);

  function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [pref, setPrefState] = React.useState<ThemePref>(readThemePref);
    const [resolved, setResolved] = React.useState(() => resolveTheme(pref));

    React.useEffect(() => {
      applyTheme(pref);
      setResolved(resolveTheme(pref));
      if (pref !== 'system') return;
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const on = () => { applyTheme(pref); setResolved(mq.matches ? 'dark' : 'light'); };
      mq.addEventListener('change', on);
      return () => mq.removeEventListener('change', on);
    }, [pref]);

    const setPref = React.useCallback((p: ThemePref) => {
      try {
        window.localStorage.setItem(KEY, p);
      } catch {
        /* storage can be blocked: the choice then lasts for this visit only */
      }
      setPrefState(p);
    }, []);

    const value = React.useMemo(() => ({ pref, resolved, setPref }), [pref, resolved, setPref]);
    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
  }

  return { ThemeProvider, useTheme, readThemePref, applyTheme };
}
