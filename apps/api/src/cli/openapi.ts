import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { createDeps } from '../container.js';

const deps = createDeps(loadConfig({ ...process.env, KEYCLOAK_ADMIN_SYNC: 'false' }));
const app = await buildApp(deps);
await app.ready();
const out = join(dirname(fileURLToPath(import.meta.url)), '../../../../docs/api/openapi.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(app.swagger(), null, 2) + '\n');
console.log(`wrote ${out}`);
await app.close();
await deps.db.destroy();
