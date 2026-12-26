import { describe, expect, it } from 'vitest';
import { loadConfig, publicExamples } from '../src/config.js';

describe('default settings', () => {
  it('allow only this computer, by exact address', () => {
    const origins = loadConfig({}).CORS_ORIGINS.split(',');
    expect(origins).toContain('http://localhost:6710');
    expect(origins).toContain('http://localhost:6720');
    for (const o of origins) expect(o).toMatch(/^http:\/\/(localhost|127\.0\.0\.1):67\d\d$/);
  });
});

describe('passwords', () => {
  it('names every setting that still has a public example value, and nothing else', () => {
    expect(publicExamples(loadConfig({}))).toEqual(['DB_OWNER_PASSWORD', 'DB_APP_PASSWORD', 'S3_SECRET_KEY', 'KEYCLOAK_ADMIN_CLIENT_SECRET', 'SIGNING_SECRET']);
    expect(publicExamples(loadConfig({ DB_APP_PASSWORD: '' }))).toContain('DB_APP_PASSWORD'); // an empty line in .env
    const own = { DB_OWNER_PASSWORD: 'a', DB_APP_PASSWORD: 'b', S3_SECRET_KEY: 'c', KEYCLOAK_ADMIN_CLIENT_SECRET: 'd', SIGNING_SECRET: 'e' };
    expect(publicExamples(loadConfig(own))).toEqual([]);
    expect(publicExamples(loadConfig({ ...own, SIGNING_SECRET: 'change-me' }))).toEqual(['SIGNING_SECRET']);
  });
  it('puts the database passwords in the addresses, unless a whole address is given', () => {
    expect(loadConfig({ DB_APP_PASSWORD: 'p@ss/1' }).DATABASE_URL).toBe('postgres://barrow_app:p%40ss%2F1@127.0.0.1:6732/barrow');
    expect(loadConfig({ DATABASE_URL: 'postgres://x@db/y', DB_APP_PASSWORD: 'z' }).DATABASE_URL).toBe('postgres://x@db/y');
  });
  it('listens only on this computer unless told otherwise', () => expect(loadConfig({}).API_HOST).toBe('127.0.0.1'));
});
