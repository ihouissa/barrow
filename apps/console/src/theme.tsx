import { createTheme } from '@barrow/ui';

export type { ThemePref } from '@barrow/ui';
export const { ThemeProvider, useTheme, readThemePref, applyTheme } = createTheme('barrow.console.theme');
