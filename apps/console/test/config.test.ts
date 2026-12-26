import { afterEach, describe, expect, it, vi } from 'vitest';

async function configFor(url: string) {
  vi.resetModules();
  const u = new URL(url);
  vi.stubGlobal('window', { location: { hostname: u.hostname, protocol: u.protocol } });
  return import('../src/config');
}
afterEach(() => vi.unstubAllGlobals());

describe('endpoints follow the page origin', () => {
  it('plain http uses the 67xx ports', async () => {
    const c = await configFor('http://localhost:6710/');
    expect(c.API_URL).toBe('http://localhost:6700');
    expect(c.KEYCLOAK_URL).toBe('http://localhost:6780');
  });
  it('https uses the https API and Keycloak ports', async () => {
    const c = await configFor('https://site.example.test:6742/');
    expect(c.API_URL).toBe('https://site.example.test:6743');
    expect(c.OIDC_AUTHORITY).toBe('https://site.example.test:6744/realms/barrow');
  });
});
