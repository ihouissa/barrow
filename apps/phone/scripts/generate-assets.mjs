// Generates the favicons, Apple touch icon and PWA icons for the phone app and the console
// from favicon.svg and app-icon.svg in packages/ui/assets/brand. Never hand-edit the outputs.
// Run: pnpm --filter @barrow/phone assets
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const rel = (p) => fileURLToPath(new URL(p, import.meta.url));
const brand = (f) => readFileSync(rel(`../../../packages/ui/assets/brand/${f}`), 'utf8');
/** Round corners, for browser tabs. */
const tab = brand('favicon.svg');
/** Filled to the edge: the phone cuts its own shape. The drawing is in the middle 60%, so it also fits the safe area of a maskable icon. */
const home = brand('app-icon.svg');

const png = (svg, size, file) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);

const phone = (f) => rel(`../public/${f}`);
const consoleDir = rel('../../console/public/');
mkdirSync(consoleDir, { recursive: true });
mkdirSync(rel('../public'), { recursive: true });
const consolePath = (f) => consoleDir + f;

for (const out of [phone, consolePath]) {
  writeFileSync(out('icon.svg'), tab);
  await png(tab, 16, out('favicon-16.png'));
  await png(tab, 32, out('favicon-32.png'));
  await png(home, 180, out('apple-touch-icon.png'));
}
await png(home, 192, phone('icon-192.png'));
await png(home, 512, phone('icon-512.png'));
await png(home, 512, phone('icon-maskable-512.png'));
console.log('icons written');
