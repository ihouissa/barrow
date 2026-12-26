// Fails if components or apps hardcode design values: hex colours, Tailwind palette classes, raw ms durations.
// Allow a deliberate one-off by putting `barrow-allow-hardcoded` on the same line and recording it in DESIGN.md.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const roots = ['packages/ui/src/components', 'packages/ui/src/lib', 'apps/console/src', 'apps/phone/src'].map((r) => join(repo, r));

const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white';
const rules = [
  [/#[0-9a-fA-F]{3,8}\b/, 'hex colour'],
  [new RegExp(`\\b(bg|text|border|ring|fill|stroke|from|to|via|divide|outline|shadow|decoration|accent|caret)-(${PALETTE})(-\\d{2,3})?\\b`), 'Tailwind palette class'],
  [/\brgba?\(|\bhsla?\(/, 'colour function'],
  [/\b(duration|delay)-\d+\b/, 'raw Tailwind duration'],
  [/\b\d+ms\b/, 'raw millisecond value'],
];

function* walk(dir) {
  let entries;
  try { entries = readdirSync(dir); } catch { return; }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(tsx?|css)$/.test(e)) yield p;
  }
}

let bad = 0;
for (const root of roots) {
  for (const file of walk(root)) {
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (line.includes('barrow-allow-hardcoded')) return;
      for (const [re, what] of rules) {
        if (re.test(line)) {
          bad++;
          console.error(`${relative(repo, file)}:${i + 1}: ${what}: ${line.trim().slice(0, 110)}`);
        }
      }
    });
  }
}
if (bad) {
  console.error(`\n${bad} hardcoded design value(s). Use a token (see DESIGN.md).`);
  process.exit(1);
}
console.log('No hardcoded design values in components or apps.');
