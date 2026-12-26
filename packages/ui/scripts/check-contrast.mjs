// WCAG 2.x contrast check over the semantic token pairs, light and dark themes.
// Reads tokens/barrow.tokens.json directly. Exits 1 if any pair is below its threshold.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toHex } from './oklch.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tokens = JSON.parse(readFileSync(resolve(root, 'tokens/barrow.tokens.json'), 'utf8'));

const lookup = (path) => path.split('.').reduce((o, k) => o?.[k], tokens);
function resolveValue(v) {
  const m = /^\{(.+)\}$/.exec(v);
  return m ? resolveValue(lookup(m[1]).$value) : toHex(v);
}
/** Semantic token in a theme; dark falls back to the light value. */
function color(name, theme) {
  const t = (theme === 'dark' && tokens.color.dark[name]) || tokens.color.semantic[name];
  if (!t) throw new Error(`unknown token ${name}`);
  return resolveValue(t.$value).slice(0, 7);
}
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const TEXT = 4.5;
const UI = 3;
/** [foreground token, background token, threshold, label] */
const surfaces = ['surface-page', 'surface-card', 'surface-inset', 'surface-overlay'];
const pairs = [
  ...['text', 'text-secondary', 'text-muted', 'link'].flatMap((t) => surfaces.map((s) => [t, s, TEXT])),
  ['text', 'surface-side', TEXT], ['text-secondary', 'surface-side', TEXT], ['text', 'surface-inset-hover', TEXT], ['text-secondary', 'surface-inset-hover', TEXT], ['text-inverse', 'surface-inverse', TEXT],
  ['brand-foreground', 'brand', TEXT], ['brand-foreground', 'brand-hover', TEXT], ['brand-foreground', 'brand-active', TEXT],
  ['brand-tint-fg', 'brand-tint', TEXT], ['text', 'brand-tint', TEXT], ['text-secondary', 'brand-tint', TEXT], ['text-muted', 'brand-tint', TEXT], ['link', 'brand-tint', TEXT],
  ['marker-foreground', 'marker', TEXT],
  ['danger-fg', 'danger-hover', TEXT],
  // Edges, icons and filled shapes that carry meaning.
  ...['accent', 'brand', 'border-strong', 'focus-ring', 'success-bg', 'warning-bg', 'danger-bg', 'info-bg'].flatMap((t) => ['surface-page', 'surface-card'].map((s) => [t, s, UI])),
  ['focus-ring', 'surface-inset', UI], ['focus-ring', 'surface-overlay', UI], ['border-strong', 'surface-overlay', UI], ['brand', 'surface-inset', UI], ['accent', 'brand-tint', UI],
  ['button-secondary-fg', 'button-secondary-bg', TEXT],
  ...['success', 'warning', 'danger', 'info'].flatMap((s) => [
    [`${s}-fg`, `${s}-bg`, TEXT],
    [`${s}-tint-fg`, `${s}-tint`, TEXT],
    ...surfaces.map((x) => [`${s}-tint-fg`, x, TEXT]),
  ]),
];
// component-tier colours resolve through the same tokens
const comp = {
  'button-secondary-fg': tokens.component.button.secondary.fg.$value,
  'button-secondary-bg': tokens.component.button.secondary.bg.$value,
};
function colorOf(name, theme) {
  return comp[name] ? resolveValueTheme(comp[name], theme) : color(name, theme);
}
function resolveValueTheme(ref, theme) {
  const m = /^\{color\.semantic\.(.+)\}$/.exec(ref);
  return m ? color(m[1], theme) : resolveValue(ref).slice(0, 7);
}

let failed = 0;
const rows = [];
for (const theme of ['light', 'dark']) {
  for (const [fg, bg, min] of pairs) {
    const r = ratio(colorOf(fg, theme), colorOf(bg, theme));
    const ok = r >= min;
    if (!ok) failed++;
    rows.push(`${ok ? 'PASS' : 'FAIL'}  ${theme.padEnd(5)} ${fg.padEnd(26)} on ${bg.padEnd(24)} ${r.toFixed(2).padStart(5)}  (min ${min})`);
  }
}
console.log(rows.join('\n'));
console.log(failed ? `\n${failed} pair(s) below threshold` : `\nAll ${rows.length} pairs pass WCAG AA`);
process.exit(failed ? 1 : 0);
