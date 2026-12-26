// Real token checks, and the real Keycloak that `pnpm infra` starts.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createKeycloakVerifier } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { seedData } from '../src/seed.js';
import { createKeycloakAdmin } from '../src/services/keycloakAdmin.js';
import { BUILDER, makeApp, type TestApp } from './helpers.js';

const KC = 'http://127.0.0.1:6780';
/** The admin password from infra/.env, or the default. */
const adminPassword = () => {
  if (process.env.KEYCLOAK_ADMIN_PASSWORD) return process.env.KEYCLOAK_ADMIN_PASSWORD;
  try { return /^KEYCLOAK_ADMIN_PASSWORD=(.+)$/m.exec(readFileSync(new URL('../../../infra/.env', import.meta.url), 'utf8'))?.[1] ?? 'admin'; } catch { return 'admin'; }
};

describe('token checks (real code, local keys)', () => {
  let jwksServer: Server; let verify: (t: string) => Promise<any>;
  let privateKey: any; let publicJwk: JWK; let otherKey: any;
  const ISS = (realm = 'barrow') => `http://kc.example.test/realms/${realm}`;
  const sign = (claims: Record<string, unknown> = {}, o: { key?: any; alg?: string; kid?: string; exp?: string | number; nbf?: string | number; omit?: string[] } = {}) => {
    const body: Record<string, unknown> = { azp: 'barrow-console', typ: 'Bearer', sub: randomUUID(), iss: ISS(), email: 'x@y.test', ...claims };
    for (const k of o.omit ?? []) delete body[k];
    let j = new SignJWT(body).setProtectedHeader({ alg: o.alg ?? 'RS256', kid: o.kid ?? 'k1' }).setIssuedAt();
    j = o.exp === undefined ? j.setExpirationTime('5m') : j.setExpirationTime(o.exp);
    if (o.nbf !== undefined) j = j.setNotBefore(o.nbf);
    return j.sign(o.key ?? privateKey);
  };
  beforeAll(async () => {
    const kp = await generateKeyPair('RS256', { extractable: true }); privateKey = kp.privateKey;
    otherKey = (await generateKeyPair('RS256')).privateKey;
    publicJwk = { ...(await exportJWK(kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    jwksServer = createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [publicJwk] })); });
    await new Promise<void>((r) => jwksServer.listen(0, '127.0.0.1', r));
    verify = createKeycloakVerifier(loadConfig({ ...process.env, KEYCLOAK_URL: `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}` }));
  });
  afterAll(async () => { await new Promise((r) => jwksServer.close(r)); });
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

  it('accepts the plain http and the https address of the same Keycloak', async () => {
    for (const iss of ['http://localhost:6780/realms/barrow', 'https://barrow.example.test:6744/realms/barrow']) expect((await verify(await sign({ iss }))).azp).toBe('barrow-console');
  });
  it('accepts a well-formed access token (control)', async () => { expect((await verify(await sign())).azp).toBe('barrow-console'); });
  it('rejects alg=none', async () => {
    await expect(verify(`${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'a', iss: ISS(), azp: 'barrow-console', typ: 'Bearer', exp: 9999999999 })}.`)).rejects.toThrow();
    await expect(verify(`${b64({ alg: 'None', kid: 'k1' })}.${b64({ sub: 'a', iss: ISS(), azp: 'barrow-console', typ: 'Bearer', exp: 9999999999 })}.x`)).rejects.toThrow();
  });
  it('rejects algorithm confusion (HS256 signed with the public key as the secret)', async () => {
    const { createHmac } = await import('node:crypto');
    const head = b64({ alg: 'HS256', typ: 'JWT', kid: 'k1' });
    const body = b64({ sub: 'a', iss: ISS(), azp: 'barrow-console', typ: 'Bearer', exp: 9999999999 });
    for (const secret of [JSON.stringify(publicJwk), String(publicJwk.n)]) {
      const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
      await expect(verify(`${head}.${body}.${sig}`)).rejects.toThrow();
    }
  });
  it('rejects wrong signing key, unknown kid, tampered payload', async () => {
    await expect(verify(await sign({}, { key: otherKey }))).rejects.toThrow();
    await expect(verify(await sign({}, { kid: 'nope' }))).rejects.toThrow();
    const [h, p, s] = (await sign()).split('.');
    await expect(verify(`${h}.${b64({ ...JSON.parse(Buffer.from(p!, 'base64url').toString()), sub: 'admin' })}.${s}`)).rejects.toThrow();
  });
  it('rejects expired and not-yet-valid tokens', async () => {
    await expect(verify(await sign({}, { exp: Math.floor(Date.now() / 1000) - 3600 }))).rejects.toThrow();
    await expect(verify(await sign({}, { nbf: Math.floor(Date.now() / 1000) + 3600 }))).rejects.toThrow();
  });
  it('rejects a token from another realm or issuer', async () => {
    await expect(verify(await sign({ iss: ISS('other') }))).rejects.toThrow();
    await expect(verify(await sign({ iss: 'http://evil.example.test/realms/barrow-evil' }))).rejects.toThrow();
    await expect(verify(await sign({ iss: 'https://evil.example.test/' }))).rejects.toThrow();
    await expect(verify(await sign({}, { omit: ['iss'] }))).rejects.toThrow();
  });
  it('rejects tokens minted for other clients (azp), and tokens without sub', async () => {
    for (const azp of ['account', 'admin-cli', 'barrow-api-admin', 'some-other-app', '']) await expect(verify(await sign({ azp })), azp).rejects.toThrow();
    await expect(verify(await sign({}, { omit: ['azp'] }))).rejects.toThrow();
    await expect(verify(await sign({}, { omit: ['sub'] }))).rejects.toThrow();
  });
  it('refresh, ID and offline tokens are not accepted as access tokens (typ must be Bearer)', async () => {
    for (const typ of ['Refresh', 'ID', 'Offline', 'Serialized-ID', 'Logout']) await expect(verify(await sign({ typ })), typ).rejects.toThrow();
    await expect(verify(await sign({}, { omit: ['typ'] }))).rejects.toThrow();
  });
});

describe('the real Keycloak', () => {
  let t: TestApp; let admin = '';
  const made: string[] = [];
  const kc = (path: string, init: RequestInit = {}) => fetch(`${KC}/admin/realms/barrow${path}`, { ...init, headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' } });
  const token = async (form: Record<string, string>, realm = 'barrow') => (await (await fetch(`${KC}/realms/${realm}/protocol/openid-connect/token`, { method: 'POST', body: new URLSearchParams(form) })).json()) as any;
  const signIn = (email: string, password = seedData.password) => token({ grant_type: 'password', client_id: 'barrow-dev-direct', username: email, password, scope: 'openid' });
  const roles = async (id: string) => ((await (await kc(`/users/${id}/role-mappings/realm`)).json()) as { name: string }[]).map((r) => r.name);
  /** Accounts made for this run only, so nobody's authenticator app on a sample account can break the tests. */
  const person = async (twoStep: boolean) => {
    const email = `e2e-${randomUUID().slice(0, 8)}@barrow.test`;
    const r = await kc('/users', { method: 'POST', body: JSON.stringify({ username: email, email, firstName: 'E2E', lastName: 'Test', enabled: true, emailVerified: true, credentials: [{ type: 'password', value: seedData.password, temporary: false }] }) });
    expect(r.status).toBe(201);
    const id = r.headers.get('location')!.split('/').pop()!;
    made.push(id);
    if (twoStep) expect((await kc(`/users/${id}/role-mappings/realm`, { method: 'POST', body: JSON.stringify([await (await kc('/roles/two_step')).json()]) })).status).toBe(204);
    return { id, email };
  };
  beforeAll(async () => {
    admin = (await token({ grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: adminPassword() }, 'master')).access_token;
    expect(admin, 'Keycloak admin sign-in').toBeTruthy();
    t = await makeApp('keycloak', {}, { verifyToken: createKeycloakVerifier(loadConfig({ ...process.env })) });
  });
  afterAll(async () => { for (const id of made) await kc(`/users/${id}`, { method: 'DELETE' }); await t.close(); });

  it('its access token opens the API as the right person; its other tokens do not', async () => {
    const p = await person(false);
    const tk = await signIn(p.email);
    const me = (bearer: string) => t.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${bearer}` } });
    const res = await me(tk.access_token);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ user: { email: p.email }, memberships: [] });
    const service = await token({ grant_type: 'client_credentials', client_id: 'barrow-api-admin', client_secret: 'barrow-api-dev-secret' });
    for (const other of [tk.id_token, tk.refresh_token, service.access_token]) { expect(other).toBeTruthy(); expect((await me(other)).statusCode).toBe(401); }
    expect((await signIn(p.email, 'wrong')).access_token).toBeUndefined();
  });
  it('sample accounts can sign in and land in their company', async () => {
    const tk = await signIn('supervisor@barrow.test');
    const me = JSON.parse((await t.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${tk.access_token}` } })).body);
    expect(me.memberships[0]).toMatchObject({ companyId: BUILDER, role: 'supervisor' });
  });
  it('both apps must use PKCE and cannot use the password shortcut', async () => {
    const clients = (await (await kc('/clients')).json()) as any[];
    for (const [id, port] of [['barrow-console', 6710], ['barrow-phone', 6720]] as const) {
      const c = clients.find((x) => x.clientId === id);
      expect(c).toMatchObject({ publicClient: true, standardFlowEnabled: true, directAccessGrantsEnabled: false, implicitFlowEnabled: false });
      expect(c.attributes['pkce.code.challenge.method']).toBe('S256');
      expect(c.redirectUris).toContain(`http://localhost:${port}/*`);
      expect(c.redirectUris.some((u: string) => u === '*' || u.startsWith('http://*'))).toBe(false);
    }
  });
  it('the API can switch two-step sign-in on and off for one person', async () => {
    const p = await person(false);
    const warnings: string[] = [];
    const sync = createKeycloakAdmin(loadConfig({ ...process.env, KEYCLOAK_ADMIN_SYNC: 'true' }), (m) => warnings.push(m));
    for (const [on, times] of [[true, 2], [false, 2]] as const) for (let i = 0; i < times; i++) {
      await sync.setTwoStep(p.id, on);
      expect((await roles(p.id)).includes('two_step')).toBe(on);
    }
    expect(warnings).toEqual([]);
  });
  it('in a real browser sign-in, two-step people must set up an authenticator app; others go straight in', async () => {
    const script = new URL('../../../infra/keycloak/check-two-step.sh', import.meta.url).pathname;
    const login = (email: string) => execFileSync('bash', [script, email], { encoding: 'utf8' });
    expect(login((await person(false)).email)).toContain('Location: http://localhost:6710/cb?');
    expect(login((await person(true)).email)).toContain('required-action');
  });
});
