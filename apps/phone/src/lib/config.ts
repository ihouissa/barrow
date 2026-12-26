// The apps find the API and the sign-in page from their own address, so one build works on this computer and over https.
const loc = globalThis.location;
const host = loc?.hostname ?? 'localhost';
const proto = loc?.protocol ?? 'http:';
const secure = proto === 'https:'; // https goes through a proxy on 674x (README.md, "On your phone")

export const API_URL: string = import.meta.env?.VITE_API_URL ?? `${proto}//${host}:${secure ? 6743 : 6700}`;
export const KEYCLOAK_URL: string = import.meta.env?.VITE_KEYCLOAK_URL ?? `${proto}//${host}:${secure ? 6744 : 6780}`;
export const REALM = 'barrow';
export const ISSUER = `${KEYCLOAK_URL}/realms/${REALM}`;
export const CLIENT_ID = 'barrow-phone';
export const SYNC_TAG = 'barrow-send';
