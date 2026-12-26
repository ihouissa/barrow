import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const tokens = JSON.parse(readFileSync(resolve(root, 'tokens/barrow.tokens.json'), 'utf8'));
const run = (script: string, ...args: string[]) => execFileSync('node', [resolve(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });

describe('design tokens', () => {
  it('generated CSS/TS are in sync with the DTCG source', () => {
    expect(run('build-tokens.mjs', '--check')).toContain('up to date');
  });
  it('popper lists stack above modals, or their clicks hit the scrim (regression: Select inside a Dialog)', () => {
    const z = (k: string) => tokens.z[k].$value as number;
    expect(z('dropdown')).toBeGreaterThan(z('modal'));
    expect(z('modal')).toBeGreaterThan(z('overlay'));
    expect(z('toast')).toBeGreaterThan(z('dropdown'));
    expect(z('tooltip')).toBeGreaterThan(z('dropdown'));
  });
  it('every token carries $type and $value (DTCG)', () => {
    const missing: string[] = [];
    const walk = (node: Record<string, any>, path: string[]) => {
      if ('$value' in node) { if (!node.$type) missing.push(path.join('.')); return; }
      for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) walk(v, [...path, k]);
    };
    walk(tokens, []);
    expect(missing).toEqual([]);
  });
  it('Barrow\'s green says which app this is: only the logo and the open menu item use it', () => {
    const used = (dir: string): string[] => readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile() && /\.(tsx?|css)$/.test(e.name) && !e.name.includes('.generated.')).map((e) => resolve(e.parentPath, e.name)).filter((f) => /-accent\b/.test(readFileSync(f, 'utf8')));
    const files = ['src', '../../apps/phone/src', '../../apps/console/src'].flatMap((d) => used(resolve(root, d)));
    expect(files.map((f) => basename(f)).sort()).toEqual(['logo.tsx', 'shell.tsx']);
    for (const theme of ['semantic', 'dark']) {
      const colours = tokens.color[theme] as Record<string, any>;
      expect(Object.keys(colours).filter((k) => colours[k].$value === colours.accent.$value)).toEqual(['accent']);
    }
  });
  it('"New" is a dark badge and "done" is ink: neither has a colour of its own', () => {
    for (const theme of ['semantic', 'dark']) {
      const c = tokens.color[theme] as Record<string, any>;
      expect(c.marker.$value).toBe(c.brand.$value);
      expect(c['success-tint-fg'].$value).toBe(c.text.$value);
    }
  });
  it('every pair of text and background is readable (WCAG AA), light and dark', () => {
    expect(run('check-contrast.mjs')).toContain('pass WCAG AA');
  });
  it('status colours stay apart for people with colour blindness', () => {
    expect(run('check-colour-blind.mjs')).toContain('All pairs stay apart');
  });
  it('components and apps use tokens only', () => {
    expect(run('check-no-hardcoded.mjs')).toContain('No hardcoded design values');
  });
});
