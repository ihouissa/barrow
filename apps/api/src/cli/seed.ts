import { loadConfig } from '../config.js';
import { seed } from '../seed.js';
import { createS3Storage } from '../services/storage.js';

const config = loadConfig();
const storage = createS3Storage(config);
await storage.ensureBuckets();
await seed(config.DATABASE_OWNER_URL, console.log, storage);
