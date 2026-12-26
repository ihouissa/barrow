// Generates infra/keycloak/barrow-realm.json, and the list for one-tap sample sign-in, from infra/seed/people.json.
// Usage: pnpm realm
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(join(here, '../seed/people.json'), 'utf8'));
// PUBLIC_HOST (optional, in .env) is the https host name you reach this computer by, for example from a phone.
// The console is then on port 6742 and the phone app on 6741 of that host.
const hosts = ['localhost', '127.0.0.1'];
const publicHost = process.env.PUBLIC_HOST;
const origins = (port, httpsPort) => [...hosts.map((h) => `http://${h}:${port}`), ...(publicHost ? [`https://${publicHost}:${httpsPort}`] : [])];
const uris = (port, httpsPort) => origins(port, httpsPort).map((o) => `${o}/*`);

const client = (clientId, redirectUris, webOrigins, extra = {}) => ({
  clientId, enabled: true, publicClient: true, protocol: 'openid-connect',
  standardFlowEnabled: true, directAccessGrantsEnabled: false, implicitFlowEnabled: false,
  redirectUris, webOrigins, rootUrl: '', baseUrl: '',
  attributes: { 'pkce.code.challenge.method': 'S256', 'post.logout.redirect.uris': '+' },
  defaultClientScopes: ['basic', 'web-origins', 'profile', 'email', 'roles'], ...extra,
});

const users = seed.users.map((u) => {
  const [first, ...rest] = u.name.split(' ');
  // Real site managers get two_step when they are approved. The sample ones skip it, so you can look around without an authenticator app.
  const twoStep = !!u.platformAdmin;
  return {
    id: u.id, username: u.email, email: u.email, emailVerified: true, enabled: true,
    firstName: first, lastName: rest.join(' '),
    credentials: [{ type: 'password', value: seed.password, temporary: false }],
    realmRoles: twoStep ? ['two_step'] : [],
  };
});
users.push({
  username: 'service-account-barrow-api-admin', enabled: true, serviceAccountClientId: 'barrow-api-admin',
  clientRoles: { 'realm-management': ['manage-users', 'view-users', 'query-users'] },
});

const realm = {
  realm: 'barrow', enabled: true, displayName: 'Barrow', loginTheme: 'barrow',
  registrationAllowed: true, registrationEmailAsUsername: true, loginWithEmailAllowed: true,
  duplicateEmailsAllowed: false, resetPasswordAllowed: true, verifyEmail: false, sslRequired: 'none',
  bruteForceProtected: true, accessTokenLifespan: 900,
  passwordPolicy: 'length(10)',
  otpPolicyType: 'totp', otpPolicyAlgorithm: 'HmacSHA1', otpPolicyDigits: 6, otpPolicyPeriod: 30,
  roles: { realm: [{ name: 'two_step', description: 'Site managers and platform admins. A code from an authenticator app is required at sign-in.' }] },
  browserFlow: 'barrow browser',
  authenticatorConfig: [{ alias: 'two-step-condition', config: { condUserRole: 'two_step', negate: 'false' } }],
  authenticationFlows: [
    {
      alias: 'barrow browser', description: 'Browser flow with TOTP required for two_step users', providerId: 'basic-flow', topLevel: true, builtIn: false,
      authenticationExecutions: [
        { authenticator: 'auth-cookie', requirement: 'ALTERNATIVE', priority: 10, userSetupAllowed: false, autheticatorFlow: false },
        { authenticator: 'identity-provider-redirector', requirement: 'ALTERNATIVE', priority: 25, userSetupAllowed: false, autheticatorFlow: false },
        { flowAlias: 'barrow browser forms', requirement: 'ALTERNATIVE', priority: 30, userSetupAllowed: false, autheticatorFlow: true },
      ],
    },
    {
      alias: 'barrow browser forms', description: 'Username/password then conditional OTP', providerId: 'basic-flow', topLevel: false, builtIn: false,
      authenticationExecutions: [
        { authenticator: 'auth-username-password-form', requirement: 'REQUIRED', priority: 10, userSetupAllowed: false, autheticatorFlow: false },
        { flowAlias: 'barrow conditional otp', requirement: 'CONDITIONAL', priority: 20, userSetupAllowed: false, autheticatorFlow: true },
      ],
    },
    {
      alias: 'barrow conditional otp', description: 'OTP only for two_step role holders', providerId: 'basic-flow', topLevel: false, builtIn: false,
      authenticationExecutions: [
        { authenticator: 'conditional-user-role', authenticatorConfig: 'two-step-condition', requirement: 'REQUIRED', priority: 10, userSetupAllowed: false, autheticatorFlow: false },
        { authenticator: 'auth-otp-form', requirement: 'REQUIRED', priority: 20, userSetupAllowed: false, autheticatorFlow: false },
      ],
    },
  ],
  clients: [
    client('barrow-console', uris(6710, 6742), origins(6710, 6742)),
    client('barrow-phone', uris(6720, 6741), origins(6720, 6741)),
    // Dev/test only: password grant so scripts can fetch a token. Bypasses the browser flow, so no MFA prompt.
    client('barrow-dev-direct', [], ['+'], { directAccessGrantsEnabled: true, standardFlowEnabled: false }),
    {
      clientId: 'barrow-api-admin', enabled: true, publicClient: false, secret: process.env.KEYCLOAK_ADMIN_CLIENT_SECRET || 'barrow-api-dev-secret',
      serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, protocol: 'openid-connect',
    },
  ],
  users,
};
writeFileSync(join(here, 'barrow-realm.json'), JSON.stringify(realm, null, 2) + '\n');
console.log('wrote barrow-realm.json');

// The sign-in page loads this only when SAMPLE_SIGN_IN is set (see docker-compose.yml). Platform admins are left out: they need an authenticator app.
const sample = {
  password: seed.password,
  people: seed.users.filter((u) => !u.platformAdmin).map((u) => ({ email: u.email, name: u.name, hint: u.signInHint ?? `${u.trade}, ${u.employer}`, main: !!u.signInHint })),
};
const jsDir = join(here, 'themes/barrow/login/resources/js');
mkdirSync(jsDir, { recursive: true });
writeFileSync(join(jsDir, 'sample-people-data.js'), `window.BARROW_SAMPLE = ${JSON.stringify(sample, null, 2)};\n`);
console.log('wrote sample-people-data.js');
