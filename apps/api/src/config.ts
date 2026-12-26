import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Public examples, so that Barrow starts without any settings. Everybody can read them: see docs/settings.md for what to change before real use. */
const EXAMPLES = {
  DB_OWNER_PASSWORD: 'barrow_owner_dev', DB_APP_PASSWORD: 'barrow_app_dev', S3_SECRET_KEY: 'barrow_minio_dev',
  KEYCLOAK_ADMIN_CLIENT_SECRET: 'barrow-api-dev-secret', SIGNING_SECRET: 'dev-only-signing-secret-change-me',
};

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  /** Only this computer. In Docker it is 0.0.0.0, and docker-compose.yml decides who can reach the port. */
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().default(6700),
  // Postgres: the owner runs migrations and the sample data; the app role serves requests, so row-level security applies.
  // Set only the two passwords, or two whole addresses for a database somewhere else.
  DB_APP_PASSWORD: z.string().default(EXAMPLES.DB_APP_PASSWORD),
  DB_OWNER_PASSWORD: z.string().default(EXAMPLES.DB_OWNER_PASSWORD),
  DATABASE_URL: z.string().default(''),
  DATABASE_OWNER_URL: z.string().default(''),
  KEYCLOAK_URL: z.string().default('http://127.0.0.1:6780'),
  KEYCLOAK_REALM: z.string().default('barrow'),
  KEYCLOAK_ALLOWED_CLIENTS: z.string().default('barrow-console,barrow-phone,barrow-dev-direct'),
  KEYCLOAK_ADMIN_SYNC: bool.default(true),
  KEYCLOAK_ADMIN_CLIENT_ID: z.string().default('barrow-api-admin'),
  KEYCLOAK_ADMIN_CLIENT_SECRET: z.string().default(EXAMPLES.KEYCLOAK_ADMIN_CLIENT_SECRET),
  /** Web addresses of the console and the phone app that may call this API, comma separated. */
  CORS_ORIGINS: z.string().default('http://localhost:6710,http://127.0.0.1:6710,http://localhost:6720,http://127.0.0.1:6720'),
  S3_ENDPOINT: z.string().default('http://127.0.0.1:6790'),
  S3_ACCESS_KEY: z.string().default('barrow_minio'),
  S3_SECRET_KEY: z.string().default(EXAMPLES.S3_SECRET_KEY),
  S3_REGION: z.string().default('us-east-1'),
  PHOTOS_BUCKET: z.string().default('barrow-photos'),
  AUDIT_BUCKET: z.string().default('barrow-change-log'),
  /** Key prefix inside the change log bucket. Tests set one per run so parallel runs never share object keys. */
  AUDIT_ARCHIVE_PREFIX: z.string().default(''),
  /** How long archived change log batches are locked. Cannot be shortened afterwards. */
  AUDIT_RETENTION_DAYS: z.coerce.number().int().min(1).default(365),
  AUDIT_ARCHIVE_INTERVAL_MIN: z.coerce.number().min(0).default(1440),
  /** The speech service (whisper.cpp). Leave empty to keep recordings without words. */
  VOICE_URL: z.string().default('http://127.0.0.1:6735'),
  /** The small helper that only names the language. Optional. */
  VOICE_LANGUAGE_URL: z.string().default('http://127.0.0.1:6736'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().default(6733),
  SMTP_HOST: z.string().default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().default(6725),
  MAIL_FROM: z.string().default('Barrow <no-reply@barrow.test>'),
  // Web push keys. Made on first start and kept in apps/api/.data when not set.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:hello@barrow.test'),
  /** Signs short-lived photo links and live-update tickets. */
  SIGNING_SECRET: z.string().default(EXAMPLES.SIGNING_SECRET),
  PHOTO_URL_TTL_SECONDS: z.coerce.number().default(900),
});

export type Config = z.infer<typeof schema>;
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  // An empty line in infra/.env means "not set", as it does in docker-compose.yml. An empty VOICE_URL is a real choice.
  const c = schema.parse(Object.fromEntries(Object.entries(env).filter(([k, v]) => v !== '' || !(k in EXAMPLES))));
  const local = (user: string, password: string) => `postgres://${user}:${encodeURIComponent(password)}@127.0.0.1:6732/barrow`;
  return { ...c, DATABASE_URL: c.DATABASE_URL || local('barrow_app', c.DB_APP_PASSWORD), DATABASE_OWNER_URL: c.DATABASE_OWNER_URL || local('barrow_owner', c.DB_OWNER_PASSWORD) };
};

/** Names of the settings that still have the public example value. The API prints them when it starts. */
export const publicExamples = (c: Config): string[] => (Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[]).filter((k) => c[k] === EXAMPLES[k] || c[k] === 'change-me');
