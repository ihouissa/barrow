// Shows the status colours, the main button and Barrow's green as people with the common kinds of colour blindness see them (Machado and others, 2009, full strength),
// and measures how far apart they stay (distance in OKLab; 0.02 is just visible). Every status also has an icon and words, so colour never works alone.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hexToLinear, linearToOklab, toHex } from './oklch.mjs';

const tokens = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../tokens/barrow.tokens.json'), 'utf8'));
const resolveValue = (v) => { const m = /^\{(.+)\}$/.exec(v); return m ? resolveValue(m[1].split('.').reduce((o, k) => o[k], tokens).$value) : toHex(v); };
const colour = (name, theme) => resolveValue(((theme === 'dark' && tokens.color.dark[name]) || tokens.color.semantic[name]).$value);

const KINDS = {
  'full colour': [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'no red (protan)': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  'no green (deutan)': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  'no blue (tritan)': [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const see = (hex, m) => { const c = hexToLinear(hex); return linearToOklab(m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2])))); };
/** Pairs that stand next to each other in the apps. */
const PAIRS = [['danger-bg', 'brand'], ['danger-bg', 'success-bg'], ['danger-bg', 'info-bg'], ['danger-tint-fg', 'text-secondary'], ['danger-tint', 'info-tint'], ['warning-tint', 'info-tint'], ['marker', 'surface-card'], ['brand', 'surface-inset'], ['accent', 'text']];
/** Red and amber boxes are close for some people, so the box and its text and icon count together. */
const BOXES = [['danger', 'warning']];
const MIN = 0.04;

let bad = 0;
const apart = (a, b, theme, m) => { const [x, y] = [see(colour(a, theme), m), see(colour(b, theme), m)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const report = (theme, kind, name, d) => {
  if (d < MIN) bad++;
  console.log(`${d < MIN ? 'FAIL' : 'PASS'}  ${theme.padEnd(5)} ${kind.padEnd(18)} ${name}: ${d.toFixed(3)}`);
};
for (const theme of ['light', 'dark']) for (const [kind, m] of Object.entries(KINDS)) {
  for (const [a, b] of PAIRS) report(theme, kind, `${a} / ${b}`, apart(a, b, theme, m));
  for (const [a, b] of BOXES) report(theme, kind, `${a} box / ${b} box`, Math.max(apart(`${a}-tint`, `${b}-tint`, theme, m), apart(`${a}-tint-fg`, `${b}-tint-fg`, theme, m)));
}
console.log(bad ? `\n${bad} pair(s) too close (min ${MIN})` : '\nAll pairs stay apart');
process.exit(bad ? 1 : 0);
