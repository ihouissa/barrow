import { loadConfig } from '../config.js';
import { migrate } from '../migrate.js';

await migrate(loadConfig().DATABASE_OWNER_URL);
