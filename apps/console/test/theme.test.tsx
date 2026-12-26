import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, readThemePref, useTheme } from '../src/theme';

function Probe() {
  const { pref, resolved, setPref } = useTheme();
  return (
    <>
      <p data-testid="state">{pref}/{resolved}</p>
      <button onClick={() => setPref('dark')}>dark</button>
      <button onClick={() => setPref('system')}>system</button>
    </>
  );
}

function mockSystem(dark: boolean) {
  let listener: (() => void) | null = null;
  const mq = { matches: dark, addEventListener: (_: string, l: () => void) => (listener = l), removeEventListener: () => (listener = null) };
  window.matchMedia = vi.fn().mockReturnValue(mq) as never;
  return { flip: () => { mq.matches = !mq.matches; listener?.(); } };
}

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('theme', () => {
  it('is light until somebody chooses', () => {
    mockSystem(true);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId('state')).toHaveTextContent('light/light');
  });

  it('can follow the device, and re-resolves when the device changes', () => {
    const sys = mockSystem(true);
    window.localStorage.setItem('barrow.console.theme', 'system');
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId('state')).toHaveTextContent('system/dark');
    expect(document.documentElement.dataset.theme).toBe('system');
    act(() => sys.flip());
    expect(screen.getByTestId('state')).toHaveTextContent('system/light');
  });

  it('persists an explicit choice and applies it to the document', async () => {
    mockSystem(false);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    await userEvent.click(screen.getByText('dark'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByTestId('state')).toHaveTextContent('dark/dark');
    expect(readThemePref()).toBe('dark');
  });

  it('ignores a bad stored value', () => {
    window.localStorage.setItem('barrow.console.theme', 'purple');
    expect(readThemePref()).toBe('light');
  });
});
