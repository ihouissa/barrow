import { afterEach, describe, expect, it, vi } from 'vitest';

async function configFor(url: string) {
  vi.resetModules();
  const u = new URL(url);
  vi.stubGlobal('location', { hostname: u.hostname, protocol: u.protocol });
  return import('../src/lib/config');
}
afterEach(() => vi.unstubAllGlobals());

describe('endpoints follow the page origin', () => {
  it('plain http (localhost, this computer) uses the 67xx ports', async () => {
    for (const host of ['localhost', '192.0.2.10']) {
      const c = await configFor(`http://${host}:6720/`);
      expect(c.API_URL).toBe(`http://${host}:6700`);
      expect(c.KEYCLOAK_URL).toBe(`http://${host}:6780`);
    }
  });
  it('https uses the https API and Keycloak ports', async () => {
    const c = await configFor('https://site.example.test:6741/');
    expect(c.API_URL).toBe('https://site.example.test:6743');
    expect(c.KEYCLOAK_URL).toBe('https://site.example.test:6744');
    expect(c.ISSUER).toBe('https://site.example.test:6744/realms/barrow');
  });
});
