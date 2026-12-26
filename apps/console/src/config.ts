// The console finds the API and the sign-in page from its own address, so one build works on this computer and over https.
const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
const { hostname: host, protocol: proto } = typeof window === 'undefined' ? { hostname: 'localhost', protocol: 'http:' } : window.location;
const secure = proto === 'https:'; // https goes through a proxy on 674x (README.md, "On your phone")

export const API_URL = env.VITE_API_URL ?? `${proto}//${host}:${secure ? 6743 : 6700}`;
export const KEYCLOAK_URL = env.VITE_KEYCLOAK_URL ?? `${proto}//${host}:${secure ? 6744 : 6780}`;
export const PHONE_URL = env.VITE_PHONE_URL ?? `${proto}//${host}:${secure ? 6741 : 6720}`;
export const OIDC_AUTHORITY = `${KEYCLOAK_URL}/realms/barrow`;
export const OIDC_CLIENT_ID = 'barrow-console';
