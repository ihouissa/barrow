import { buildApp } from './app.js';
import { loadConfig, publicExamples } from './config.js';
import { createDeps } from './container.js';
import { startArchiveScheduler } from './services/archive.js';
import { startSpeechQueue } from './services/speechQueue.js';

const config = loadConfig();
const deps = createDeps(config);
await deps.storage.ensureBuckets();
const app = await buildApp(deps);
startArchiveScheduler(deps);
if (config.VOICE_URL) startSpeechQueue(deps);
const examples = publicExamples(config);
if (examples.length) app.log.warn(`These settings have a public example value: ${examples.join(', ')}. That is fine on your own computer. Change them before other people use Barrow (docs/settings.md).`);
await app.listen({ host: config.API_HOST, port: config.API_PORT });
